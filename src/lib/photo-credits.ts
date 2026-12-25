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
    title: "Ghanaian Cocoa Farmer on Phone",
    author: "IanCamp",
    license: "CC BY-SA 4.0",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Ghanaian_Cocoa_Farmer_on_Phone.jpg",
  },
  {
    file: "/images/team-meeting.jpg",
    title: "Cleaning solar panel",
    author: "Deo photographer",
    license: "CC BY-SA 4.0",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Cleaning_solar_panel.jpg",
  },
];
