/**
 * Credits for the photos in public/images/.
 * All come from Wikimedia Commons under free licences (public domain, CC0, CC BY, CC BY-SA).
 * CC BY / CC BY-SA require attribution: keep this list in sync with the files and shown in the footer.
 */
export type PhotoCredit = {
  /** Path under public/ as used by the components. */
  file: string;
  /** Original file title on Wikimedia Commons. */
  title: string;
  author: string;
  license: string;
  /** Commons file description page. */
  sourceUrl: string;
};

export const PHOTO_CREDITS: readonly PhotoCredit[] = [
  {
    file: "/images/hero-solar.jpg",
    title: "Photovoltaic power station, Glynn Co, GA, US",
    author: "Jud McCranie",
    license: "CC BY-SA 4.0",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Photovoltaic_power_station,_Glynn_Co,_GA,_US.jpg",
  },
  {
    file: "/images/machine-solar.jpg",
    title: "Solar panels in Gunsi",
    author: "-JvL- from Netherlands",
    license: "CC BY 2.0",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Solar_panels_in_Gunsi_(32743111213).jpg",
  },
  {
    file: "/images/machine-wind.jpg",
    title: "Wind turbines in Bozcaada",
    author: "canonim",
    license: "CC BY 2.0",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Wind_turbines_in_Bozcaada.jpg",
  },
  {
    file: "/images/machine-hydro.jpg",
    title: "Hydro power plant",
    author: "Paolo Neo",
    license: "Public domain",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Hydro_power_plant.jpg",
  },
  {
    file: "/images/machine-biogas.jpg",
    title: "Biogas plant (Costa di Rovigo)",
    author: "Threecharlie",
    license: "CC BY-SA 3.0",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Biogas_plant_(Costa_di_Rovigo).jpg",
  },
  {
    file: "/images/machine-mining.jpg",
    title: "Bitcoin mining farm",
    author: "Marko Ahtisaari",
    license: "CC BY 2.0",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Bitcoin_mining_farm.jpg",
  },
  {
    file: "/images/machine-agriculture.jpg",
    title: "Tea plantation, Western Rwanda",
    author: "Synkubito",
    license: "CC0 1.0",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Tea_plantation,_Western_Rwanda.jpg",
  },
  {
    file: "/images/machine-real_estate.jpg",
    title: "Residential building in Accra",
    author: "Kwameghana",
    license: "CC BY-SA 4.0",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Residential_building_in_Accra.jpg",
  },
  {
    file: "/images/people-phone.jpg",
    title: "Woman using smartphone while working at home with laptop and breakfast on the desk",
    author: "Shixart1985",
    license: "CC BY 2.0",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Woman_using_smartphone_while_working_at_home_with_laptop_and_breakfast_on_the_desk.jpg",
  },
  {
    file: "/images/team-meeting.jpg",
    title: "Staff meeting",
    author: "Robert Scoble",
    license: "CC BY 2.0",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Staff_meeting.jpg",
  },
];
