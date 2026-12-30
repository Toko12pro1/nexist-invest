package app.nexisinvest.forwarder

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

class JsonParseTest {

    @Test
    fun `reads objects arrays strings numbers booleans and null`() {
        val value = JsonParse.parse(
            """ {"s":"x","n":-12.5,"i":15,"t":true,"f":false,"z":null,"a":[1,"b",{"c":[]}],"o":{}} """
        )
        val obj = JsonParse.asObject(value)!!
        assertEquals("x", obj["s"])
        assertEquals(-12.5, obj["n"])
        assertEquals(15.0, obj["i"])
        assertEquals(true, obj["t"])
        assertEquals(false, obj["f"])
        assertTrue(obj.containsKey("z"))
        assertNull(obj["z"])
        assertEquals(listOf(1.0, "b", mapOf("c" to emptyList<Any?>())), obj["a"])
        assertEquals(emptyMap<String, Any?>(), obj["o"])
    }

    @Test
    fun `keeps key order`() {
        val obj = JsonParse.objectOrNull("""{"b":1,"a":2,"c":3}""")!!
        assertEquals(listOf("b", "a", "c"), obj.keys.toList())
    }

    @Test
    fun `decodes escapes and unicode`() {
        val obj = JsonParse.objectOrNull("""{"m":"656 \u2022\u2022 29","q":"a\"b\\c\/d\n\t"}""")!!
        assertEquals("656 •• 29", obj["m"])
        assertEquals("a\"b\\c/d\n\t", obj["q"])
        // Raw UTF-8 too, as the site sends it.
        assertEquals("656 •• •• 29", JsonParse.objectOrNull("{\"m\":\"656 •• •• 29\"}")!!["m"])
    }

    @Test
    fun `numbers in exponent form are read`() {
        assertEquals(1500.0, JsonParse.parse("1.5e3"))
        assertEquals(-7.0, JsonParse.parse("-7"))
    }

    @Test
    fun `invalid documents throw and parseOrNull returns null`() {
        val bad = listOf(
            "", "{", "}", "[1,]", "{\"a\":}", "{\"a\" 1}", "{a:1}", "'x'", "tru", "nul",
            "\"unterminated", "{\"a\":1} extra", "-", "[1 2]", "\"bad \\q escape\"", "\"\\u12\""
        )
        for (text in bad) {
            try {
                JsonParse.parse(text)
                fail("expected a parse error for <$text>")
            } catch (e: JsonParse.ParseException) {
                // expected
            }
            assertNull("parseOrNull <$text>", JsonParse.parseOrNull(text))
        }
        assertNull(JsonParse.parseOrNull(null))
    }

    @Test
    fun `objectOrNull refuses anything that is not an object`() {
        assertNull(JsonParse.objectOrNull("[1,2]"))
        assertNull(JsonParse.objectOrNull("\"text\""))
        assertNull(JsonParse.objectOrNull("42"))
        assertNull(JsonParse.objectOrNull("<html>Not found</html>"))
    }

    @Test
    fun `deep nesting is refused instead of overflowing the stack`() {
        val deep = "[".repeat(1000) + "]".repeat(1000)
        assertNull(JsonParse.parseOrNull(deep))
        val fine = "[".repeat(10) + "]".repeat(10)
        assertTrue(JsonParse.parseOrNull(fine) is List<*>)
    }

    @Test
    fun `typed field helpers`() {
        val obj = JsonParse.objectOrNull("""{"s":"x","b":true,"n":15,"d":1.5,"big":1e30}""")!!
        assertEquals("x", obj.jsonString("s"))
        assertNull(obj.jsonString("b"))
        assertEquals(true, obj.jsonBoolean("b"))
        assertNull(obj.jsonBoolean("s"))
        assertEquals(15L, obj.jsonLong("n"))
        assertNull(obj.jsonLong("d"))
        assertNull(obj.jsonLong("missing"))
        assertNull(obj.jsonLong("s"))
    }
}
