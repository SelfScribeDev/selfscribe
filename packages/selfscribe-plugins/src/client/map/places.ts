/**
 * Places by name (D227): a small list built in, so a map can say `Lunch @ Porto` or
 * `route Trip: Lisbon -> Porto` without coordinates and without asking anyone on the network.
 * Capitals, large and much-visited cities, and countries (at a middle point, for a pin or a
 * first view). Coordinates are rounded to about a hundred metres for cities.
 *
 * Each line: `Name|lat|lng|Country` (a country's own line has the kind `country`); a name may
 * carry other names after `/` (`New York/NYC`).
 */

const CITIES = `Lisbon|38.7223|-9.1393|Portugal
Porto/Oporto|41.1579|-8.6291|Portugal
Faro|37.0194|-7.9304|Portugal
Coimbra|40.2033|-8.4103|Portugal
Sintra|38.8029|-9.3817|Portugal
Cascais|38.6979|-9.4215|Portugal
Nazaré|39.6012|-9.0700|Portugal
Funchal|32.6669|-16.9241|Portugal
Madrid|40.4168|-3.7038|Spain
Barcelona|41.3874|2.1686|Spain
Seville/Sevilla|37.3891|-5.9845|Spain
Valencia|39.4699|-0.3763|Spain
Bilbao|43.2630|-2.9350|Spain
Granada|37.1773|-3.5986|Spain
Málaga|36.7213|-4.4214|Spain
Palma|39.5696|2.6502|Spain
Córdoba|37.8882|-4.7794|Spain
Santiago de Compostela|42.8782|-8.5448|Spain
Paris|48.8566|2.3522|France
Lyon|45.7640|4.8357|France
Marseille|43.2965|5.3698|France
Nice|43.7102|7.2620|France
Bordeaux|44.8378|-0.5792|France
Toulouse|43.6047|1.4442|France
Strasbourg|48.5734|7.7521|France
Nantes|47.2184|-1.5536|France
Lille|50.6292|3.0573|France
London|51.5074|-0.1278|United Kingdom
Manchester|53.4808|-2.2426|United Kingdom
Birmingham|52.4862|-1.8904|United Kingdom
Liverpool|53.4084|-2.9916|United Kingdom
Leeds|53.8008|-1.5491|United Kingdom
Edinburgh|55.9533|-3.1883|United Kingdom
Glasgow|55.8642|-4.2518|United Kingdom
Bristol|51.4545|-2.5879|United Kingdom
Oxford|51.7520|-1.2577|United Kingdom
Cambridge|52.2053|0.1218|United Kingdom
Cardiff|51.4816|-3.1791|United Kingdom
Belfast|54.5973|-5.9301|United Kingdom
Dublin|53.3498|-6.2603|Ireland
Cork|51.8985|-8.4756|Ireland
Galway|53.2707|-9.0568|Ireland
Amsterdam|52.3676|4.9041|Netherlands
Rotterdam|51.9244|4.4777|Netherlands
The Hague/Den Haag|52.0705|4.3007|Netherlands
Utrecht|52.0907|5.1214|Netherlands
Brussels/Bruxelles|50.8503|4.3517|Belgium
Antwerp|51.2194|4.4025|Belgium
Bruges/Brugge|51.2093|3.2247|Belgium
Ghent/Gent|51.0543|3.7174|Belgium
Luxembourg|49.6116|6.1319|Luxembourg
Berlin|52.5200|13.4050|Germany
Hamburg|53.5511|9.9937|Germany
Munich/München|48.1351|11.5820|Germany
Cologne/Köln|50.9375|6.9603|Germany
Frankfurt|50.1109|8.6821|Germany
Stuttgart|48.7758|9.1829|Germany
Düsseldorf|51.2277|6.7735|Germany
Dresden|51.0504|13.7373|Germany
Leipzig|51.3397|12.3731|Germany
Nuremberg/Nürnberg|49.4521|11.0767|Germany
Vienna/Wien|48.2082|16.3738|Austria
Salzburg|47.8095|13.0550|Austria
Innsbruck|47.2692|11.4041|Austria
Zurich/Zürich|47.3769|8.5417|Switzerland
Geneva/Genève|46.2044|6.1432|Switzerland
Bern|46.9480|7.4474|Switzerland
Basel|47.5596|7.5886|Switzerland
Lucerne/Luzern|47.0502|8.3093|Switzerland
Rome/Roma|41.9028|12.4964|Italy
Milan/Milano|45.4642|9.1900|Italy
Venice/Venezia|45.4408|12.3155|Italy
Florence/Firenze|43.7696|11.2558|Italy
Naples/Napoli|40.8518|14.2681|Italy
Turin/Torino|45.0703|7.6869|Italy
Bologna|44.4949|11.3426|Italy
Palermo|38.1157|13.3615|Italy
Genoa/Genova|44.4056|8.9463|Italy
Pisa|43.7228|10.4017|Italy
Verona|45.4384|10.9916|Italy
Vatican City|41.9029|12.4534|Vatican City
Athens|37.9838|23.7275|Greece
Thessaloniki|40.6401|22.9444|Greece
Istanbul|41.0082|28.9784|Turkey
Ankara|39.9334|32.8597|Turkey
Izmir|38.4237|27.1428|Turkey
Antalya|36.8969|30.7133|Turkey
Copenhagen/København|55.6761|12.5683|Denmark
Aarhus|56.1629|10.2039|Denmark
Stockholm|59.3293|18.0686|Sweden
Gothenburg/Göteborg|57.7089|11.9746|Sweden
Malmö|55.6050|13.0038|Sweden
Oslo|59.9139|10.7522|Norway
Bergen|60.3913|5.3221|Norway
Tromsø|69.6492|18.9553|Norway
Helsinki|60.1699|24.9384|Finland
Reykjavik/Reykjavík|64.1466|-21.9426|Iceland
Warsaw/Warszawa|52.2297|21.0122|Poland
Kraków/Krakow|50.0647|19.9450|Poland
Gdańsk/Gdansk|54.3520|18.6466|Poland
Wrocław/Wroclaw|51.1079|17.0385|Poland
Prague/Praha|50.0755|14.4378|Czechia
Brno|49.1951|16.6068|Czechia
Bratislava|48.1486|17.1077|Slovakia
Budapest|47.4979|19.0402|Hungary
Ljubljana|46.0569|14.5058|Slovenia
Zagreb|45.8150|15.9819|Croatia
Split|43.5081|16.4402|Croatia
Dubrovnik|42.6507|18.0944|Croatia
Belgrade/Beograd|44.7866|20.4489|Serbia
Sarajevo|43.8563|18.4131|Bosnia and Herzegovina
Podgorica|42.4304|19.2594|Montenegro
Skopje|41.9981|21.4254|North Macedonia
Tirana|41.3275|19.8187|Albania
Sofia|42.6977|23.3219|Bulgaria
Bucharest/București|44.4268|26.1025|Romania
Chișinău/Chisinau|47.0105|28.8638|Moldova
Kyiv/Kiev|50.4501|30.5234|Ukraine
Lviv|49.8397|24.0297|Ukraine
Odesa/Odessa|46.4825|30.7233|Ukraine
Minsk|53.9006|27.5590|Belarus
Vilnius|54.6872|25.2797|Lithuania
Riga|56.9496|24.1052|Latvia
Tallinn|59.4370|24.7536|Estonia
Moscow|55.7558|37.6173|Russia
Saint Petersburg/St Petersburg|59.9311|30.3609|Russia
Valletta|35.8989|14.5146|Malta
Nicosia|35.1856|33.3823|Cyprus
Monaco|43.7384|7.4246|Monaco
Andorra la Vella|42.5063|1.5218|Andorra
San Marino|43.9424|12.4578|San Marino
Vaduz|47.1410|9.5209|Liechtenstein
Jerusalem|31.7683|35.2137|Israel
Tel Aviv|32.0853|34.7818|Israel
Amman|31.9454|35.9284|Jordan
Petra|30.3285|35.4444|Jordan
Beirut|33.8938|35.5018|Lebanon
Damascus|33.5138|36.2765|Syria
Baghdad|33.3152|44.3661|Iraq
Tehran|35.6892|51.3890|Iran
Riyadh|24.7136|46.6753|Saudi Arabia
Jeddah|21.4858|39.1925|Saudi Arabia
Mecca|21.3891|39.8579|Saudi Arabia
Dubai|25.2048|55.2708|United Arab Emirates
Abu Dhabi|24.4539|54.3773|United Arab Emirates
Doha|25.2854|51.5310|Qatar
Kuwait City|29.3759|47.9774|Kuwait
Manama|26.2285|50.5860|Bahrain
Muscat|23.5880|58.3829|Oman
Cairo|30.0444|31.2357|Egypt
Alexandria|31.2001|29.9187|Egypt
Luxor|25.6872|32.6396|Egypt
Tunis|36.8065|10.1815|Tunisia
Algiers|36.7538|3.0588|Algeria
Casablanca|33.5731|-7.5898|Morocco
Rabat|34.0209|-6.8416|Morocco
Marrakesh/Marrakech|31.6295|-7.9811|Morocco
Fez/Fès|34.0181|-5.0078|Morocco
Tripoli|32.8872|13.1913|Libya
Khartoum|15.5007|32.5599|Sudan
Addis Ababa|9.0300|38.7400|Ethiopia
Nairobi|-1.2921|36.8219|Kenya
Mombasa|-4.0435|39.6682|Kenya
Kampala|0.3476|32.5825|Uganda
Kigali|-1.9441|30.0619|Rwanda
Dar es Salaam|-6.7924|39.2083|Tanzania
Zanzibar|-6.1659|39.2026|Tanzania
Lagos|6.5244|3.3792|Nigeria
Abuja|9.0765|7.3986|Nigeria
Accra|5.6037|-0.1870|Ghana
Dakar|14.7167|-17.4677|Senegal
Abidjan|5.3600|-4.0083|Côte d'Ivoire
Kinshasa|-4.4419|15.2663|DR Congo
Luanda|-8.8390|13.2894|Angola
Lusaka|-15.3875|28.3228|Zambia
Harare|-17.8252|31.0335|Zimbabwe
Victoria Falls|-17.9243|25.8572|Zimbabwe
Johannesburg|-26.2041|28.0473|South Africa
Cape Town|-33.9249|18.4241|South Africa
Durban|-29.8587|31.0218|South Africa
Pretoria|-25.7479|28.2293|South Africa
Windhoek|-22.5609|17.0658|Namibia
Gaborone|-24.6282|25.9231|Botswana
Maputo|-25.9692|32.5732|Mozambique
Antananarivo|-18.8792|47.5079|Madagascar
Port Louis|-20.1609|57.5012|Mauritius
Delhi|28.7041|77.1025|India
New Delhi|28.6139|77.2090|India
Mumbai/Bombay|19.0760|72.8777|India
Bangalore/Bengaluru|12.9716|77.5946|India
Chennai/Madras|13.0827|80.2707|India
Kolkata/Calcutta|22.5726|88.3639|India
Hyderabad|17.3850|78.4867|India
Jaipur|26.9124|75.7873|India
Agra|27.1767|78.0081|India
Goa|15.2993|74.1240|India
Varanasi|25.3176|82.9739|India
Karachi|24.8607|67.0011|Pakistan
Lahore|31.5204|74.3587|Pakistan
Islamabad|33.6844|73.0479|Pakistan
Kabul|34.5553|69.2075|Afghanistan
Kathmandu|27.7172|85.3240|Nepal
Dhaka|23.8103|90.4125|Bangladesh
Colombo|6.9271|79.8612|Sri Lanka
Malé|4.1755|73.5093|Maldives
Thimphu|27.4728|89.6390|Bhutan
Tashkent|41.2995|69.2401|Uzbekistan
Samarkand|39.6270|66.9750|Uzbekistan
Almaty|43.2220|76.8512|Kazakhstan
Astana|51.1694|71.4491|Kazakhstan
Bishkek|42.8746|74.5698|Kyrgyzstan
Baku|40.4093|49.8671|Azerbaijan
Tbilisi|41.7151|44.8271|Georgia
Yerevan|40.1792|44.4991|Armenia
Beijing/Peking|39.9042|116.4074|China
Shanghai|31.2304|121.4737|China
Guangzhou|23.1291|113.2644|China
Shenzhen|22.5431|114.0579|China
Chengdu|30.5728|104.0668|China
Xi'an|34.3416|108.9398|China
Hangzhou|30.2741|120.1551|China
Wuhan|30.5928|114.3055|China
Hong Kong|22.3193|114.1694|China
Macau|22.1987|113.5439|China
Taipei|25.0330|121.5654|Taiwan
Tokyo|35.6762|139.6503|Japan
Osaka|34.6937|135.5023|Japan
Kyoto|35.0116|135.7681|Japan
Hiroshima|34.3853|132.4553|Japan
Sapporo|43.0618|141.3545|Japan
Nagoya|35.1815|136.9066|Japan
Fukuoka|33.5904|130.4017|Japan
Nara|34.6851|135.8048|Japan
Seoul|37.5665|126.9780|South Korea
Busan|35.1796|129.0756|South Korea
Pyongyang|39.0392|125.7625|North Korea
Ulaanbaatar|47.8864|106.9057|Mongolia
Bangkok|13.7563|100.5018|Thailand
Chiang Mai|18.7883|98.9853|Thailand
Phuket|7.8804|98.3923|Thailand
Hanoi|21.0278|105.8342|Vietnam
Ho Chi Minh City/Saigon|10.8231|106.6297|Vietnam
Phnom Penh|11.5564|104.9282|Cambodia
Siem Reap|13.3671|103.8448|Cambodia
Vientiane|17.9757|102.6331|Laos
Yangon|16.8409|96.1735|Myanmar
Kuala Lumpur|3.1390|101.6869|Malaysia
Singapore|1.3521|103.8198|Singapore
Jakarta|-6.2088|106.8456|Indonesia
Denpasar/Bali|-8.6705|115.2126|Indonesia
Yogyakarta|-7.7956|110.3695|Indonesia
Manila|14.5995|120.9842|Philippines
Cebu|10.3157|123.8854|Philippines
Sydney|-33.8688|151.2093|Australia
Melbourne|-37.8136|144.9631|Australia
Brisbane|-27.4698|153.0251|Australia
Perth|-31.9505|115.8605|Australia
Adelaide|-34.9285|138.6007|Australia
Canberra|-35.2809|149.1300|Australia
Hobart|-42.8821|147.3272|Australia
Darwin|-12.4634|130.8456|Australia
Cairns|-16.9186|145.7781|Australia
Auckland|-36.8485|174.7633|New Zealand
Wellington|-41.2865|174.7762|New Zealand
Christchurch|-43.5321|172.6362|New Zealand
Queenstown|-45.0312|168.6626|New Zealand
Suva|-18.1248|178.4501|Fiji
Honolulu|21.3069|-157.8583|United States
New York/New York City/NYC|40.7128|-74.0060|United States
Los Angeles/LA|34.0522|-118.2437|United States
Chicago|41.8781|-87.6298|United States
Houston|29.7604|-95.3698|United States
Phoenix|33.4484|-112.0740|United States
Philadelphia|39.9526|-75.1652|United States
San Antonio|29.4241|-98.4936|United States
San Diego|32.7157|-117.1611|United States
Dallas|32.7767|-96.7970|United States
Austin|30.2672|-97.7431|United States
San Francisco|37.7749|-122.4194|United States
San Jose|37.3382|-121.8863|United States
Seattle|47.6062|-122.3321|United States
Portland|45.5152|-122.6784|United States
Denver|39.7392|-104.9903|United States
Las Vegas|36.1699|-115.1398|United States
Salt Lake City|40.7608|-111.8910|United States
Boston|42.3601|-71.0589|United States
Washington/Washington DC|38.9072|-77.0369|United States
Miami|25.7617|-80.1918|United States
Orlando|28.5383|-81.3792|United States
Atlanta|33.7490|-84.3880|United States
New Orleans|29.9511|-90.0715|United States
Nashville|36.1627|-86.7816|United States
Detroit|42.3314|-83.0458|United States
Minneapolis|44.9778|-93.2650|United States
Pittsburgh|40.4406|-79.9959|United States
Baltimore|39.2904|-76.6122|United States
Anchorage|61.2181|-149.9003|United States
Toronto|43.6532|-79.3832|Canada
Montreal/Montréal|45.5017|-73.5673|Canada
Vancouver|49.2827|-123.1207|Canada
Ottawa|45.4215|-75.6972|Canada
Calgary|51.0447|-114.0719|Canada
Edmonton|53.5461|-113.4938|Canada
Quebec City/Québec|46.8139|-71.2080|Canada
Halifax|44.6488|-63.5752|Canada
Winnipeg|49.8951|-97.1384|Canada
Mexico City/Ciudad de México|19.4326|-99.1332|Mexico
Guadalajara|20.6597|-103.3496|Mexico
Monterrey|25.6866|-100.3161|Mexico
Cancún/Cancun|21.1619|-86.8515|Mexico
Oaxaca|17.0732|-96.7266|Mexico
Guatemala City|14.6349|-90.5069|Guatemala
San Salvador|13.6929|-89.2182|El Salvador
Tegucigalpa|14.0723|-87.1921|Honduras
Managua|12.1150|-86.2362|Nicaragua
San José|9.9281|-84.0907|Costa Rica
Panama City|8.9824|-79.5199|Panama
Havana/La Habana|23.1136|-82.3666|Cuba
Kingston|17.9712|-76.7936|Jamaica
Santo Domingo|18.4861|-69.9312|Dominican Republic
San Juan|18.4655|-66.1057|Puerto Rico
Port-au-Prince|18.5944|-72.3074|Haiti
Nassau|25.0443|-77.3504|Bahamas
Bogotá/Bogota|4.7110|-74.0721|Colombia
Medellín/Medellin|6.2442|-75.5812|Colombia
Cartagena|10.3910|-75.4794|Colombia
Caracas|10.4806|-66.9036|Venezuela
Quito|-0.1807|-78.4678|Ecuador
Guayaquil|-2.1709|-79.9224|Ecuador
Lima|-12.0464|-77.0428|Peru
Cusco/Cuzco|-13.5320|-71.9675|Peru
La Paz|-16.4897|-68.1193|Bolivia
Santiago|-33.4489|-70.6693|Chile
Valparaíso/Valparaiso|-33.0472|-71.6127|Chile
Buenos Aires|-34.6037|-58.3816|Argentina
Córdoba|-31.4201|-64.1888|Argentina
Mendoza|-32.8895|-68.8458|Argentina
Ushuaia|-54.8019|-68.3030|Argentina
Montevideo|-34.9011|-56.1645|Uruguay
Asunción/Asuncion|-25.2637|-57.5759|Paraguay
São Paulo/Sao Paulo|-23.5505|-46.6333|Brazil
Rio de Janeiro/Rio|-22.9068|-43.1729|Brazil
Brasília/Brasilia|-15.8267|-47.9218|Brazil
Salvador|-12.9777|-38.5016|Brazil
Recife|-8.0476|-34.8770|Brazil
Manaus|-3.1190|-60.0217|Brazil
Belo Horizonte|-19.9167|-43.9345|Brazil
Porto Alegre|-30.0346|-51.2177|Brazil
Fortaleza|-3.7319|-38.5267|Brazil
Curitiba|-25.4284|-49.2733|Brazil`;

const COUNTRIES = `Portugal|39.5|-8.0
Spain|40.2|-3.6
France|46.6|2.4
United Kingdom/UK/Britain/Great Britain|54.0|-2.5
Ireland|53.2|-8.0
Germany|51.1|10.4
Italy|42.8|12.6
Netherlands/Holland|52.2|5.5
Belgium|50.6|4.6
Switzerland|46.8|8.2
Austria|47.6|14.1
Poland|52.0|19.4
Czechia/Czech Republic|49.8|15.5
Hungary|47.2|19.5
Greece|39.1|22.0
Turkey/Türkiye|39.0|35.2
Norway|61.5|9.0
Sweden|62.5|16.5
Finland|64.0|26.0
Denmark|56.0|9.5
Iceland|64.9|-18.6
Croatia|45.1|15.2
Romania|45.9|25.0
Bulgaria|42.7|25.3
Ukraine|49.0|31.4
Russia|61.5|90.0
Morocco|31.8|-7.1
Egypt|26.8|30.8
Kenya|0.0|37.9
Tanzania|-6.4|34.9
South Africa|-29.0|25.0
Nigeria|9.1|8.7
Ethiopia|9.1|40.5
India|22.0|79.0
China|35.0|103.0
Japan|36.2|138.3
South Korea/Korea|36.5|127.9
Thailand|15.9|100.9
Vietnam|16.0|107.8
Indonesia|-2.5|118.0
Philippines|12.9|121.8
Malaysia|4.2|102.0
Australia|-25.3|133.8
New Zealand|-41.0|174.0
United States/USA/US/America|39.8|-98.6
Canada|56.1|-106.3
Mexico|23.6|-102.6
Brazil|-14.2|-51.9
Argentina|-38.4|-63.6
Chile|-35.7|-71.5
Peru|-9.2|-75.0
Colombia|4.6|-74.3
Saudi Arabia|23.9|45.1
Iran|32.4|53.7
Israel|31.0|34.9
Pakistan|30.4|69.3
Nepal|28.4|84.1
Sri Lanka|7.9|80.8`;

export interface Place {
  name: string;
  /** Other names it goes by. */
  also: string[];
  at: [number, number];
  /** The country a city is in; empty for a country. */
  country: string;
  kind: "city" | "country";
}

/** Lower case, without accents or extra spaces: `São Paulo` and `sao  paulo` are one. */
export function fold(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
}

let list: Place[] | null = null;

/** Every place built in, read once. */
export function places(): Place[] {
  if (list) return list;
  const read = (text: string, kind: Place["kind"]): Place[] =>
    text.split("\n").map((line) => {
      const [names = "", lat = "0", lng = "0", country = ""] = line.split("|");
      const [name = "", ...also] = names.split("/");
      return { name, also, at: [Number(lat), Number(lng)] as [number, number], country, kind };
    });
  list = [...read(CITIES, "city"), ...read(COUNTRIES, "country")];
  return list;
}

/**
 * The place a name stands for: `Porto`, `sao paulo`, `NYC`, or `San José, Costa Rica` (a
 * country after a comma picks between places of one name). Null when none is built in.
 */
export function findPlace(name: string): Place | null {
  const raw = fold(name);
  if (!raw) return null;
  const comma = raw.lastIndexOf(",");
  const [want, country] = comma > 0 ? [raw.slice(0, comma).trim(), raw.slice(comma + 1).trim()] : [raw, ""];
  const named = (p: Place) => fold(p.name) === want || p.also.some((a) => fold(a) === want);
  const all = places().filter(named);
  if (country) return all.find((p) => fold(p.country) === country) ?? null;
  return all[0] ?? null;
}

/** Places whose name starts with (else holds) what was typed, best first: for a search box. */
export function searchPlaces(query: string, limit = 8): Place[] {
  const q = fold(query);
  if (!q) return [];
  const names = (p: Place) => [p.name, ...p.also].map(fold);
  const starts = places().filter((p) => names(p).some((n) => n.startsWith(q)));
  const holds = places().filter((p) => !starts.includes(p) && (names(p).some((n) => n.includes(q)) || fold(p.country).startsWith(q)));
  return [...starts, ...holds].slice(0, limit);
}

/** How it reads in a list: `Porto, Portugal`, `Portugal (country)`. */
export function placeLabel(p: Place): string {
  return p.kind === "country" ? `${p.name} (country)` : `${p.name}, ${p.country}`;
}
