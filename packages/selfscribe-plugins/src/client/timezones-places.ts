/**
 * Places the `timezones` block knows by name, each with its IANA time zone: cities, then a few
 * countries that keep one clock, then the short names people write after a time. An IANA name
 * (`Europe/Lisbon`) or its last part (`Lisbon`) is found without this table, from the browser's
 * own list of zones.
 */

/** One line a zone: the names that mean it, separated by commas, then `=` and the zone. */
const PLACES = `
London, Edinburgh, Manchester, Birmingham, Glasgow, Cardiff, Belfast, Bristol, Leeds, Liverpool = Europe/London
Dublin, Cork = Europe/Dublin
Lisbon, Porto = Europe/Lisbon
Madrid, Barcelona, Valencia, Seville, Bilbao, Malaga = Europe/Madrid
Paris, Lyon, Marseille, Toulouse, Nice, Bordeaux = Europe/Paris
Brussels, Antwerp = Europe/Brussels
Amsterdam, Rotterdam, The Hague, Utrecht, Eindhoven = Europe/Amsterdam
Luxembourg = Europe/Luxembourg
Berlin, Munich, Frankfurt, Hamburg, Cologne, Stuttgart, Düsseldorf, Leipzig, Dresden = Europe/Berlin
Zurich, Geneva, Basel, Bern, Lausanne = Europe/Zurich
Vienna, Salzburg = Europe/Vienna
Prague, Brno = Europe/Prague
Bratislava = Europe/Bratislava
Warsaw, Kraków, Gdańsk, Wrocław = Europe/Warsaw
Budapest = Europe/Budapest
Rome, Milan, Naples, Turin, Florence, Venice, Bologna = Europe/Rome
Valletta, Malta = Europe/Malta
Copenhagen, Aarhus = Europe/Copenhagen
Oslo, Bergen = Europe/Oslo
Stockholm, Gothenburg, Malmö = Europe/Stockholm
Helsinki = Europe/Helsinki
Tallinn = Europe/Tallinn
Riga = Europe/Riga
Vilnius = Europe/Vilnius
Reykjavík = Atlantic/Reykjavik
Athens, Thessaloniki = Europe/Athens
Istanbul, Ankara, Izmir = Europe/Istanbul
Bucharest = Europe/Bucharest
Sofia = Europe/Sofia
Belgrade = Europe/Belgrade
Zagreb = Europe/Zagreb
Ljubljana = Europe/Ljubljana
Sarajevo = Europe/Sarajevo
Kyiv, Kiev, Lviv, Odesa = Europe/Kyiv
Chișinău = Europe/Chisinau
Minsk = Europe/Minsk
Moscow, Saint Petersburg, St Petersburg = Europe/Moscow
Nicosia = Asia/Nicosia
New York, New York City, NYC, Boston, Washington, Washington DC, Philadelphia, Atlanta, Miami, Orlando, Detroit, Pittsburgh, Charlotte, Baltimore = America/New_York
Toronto, Montreal, Ottawa, Quebec = America/Toronto
Halifax = America/Halifax
St John's = America/St_Johns
Chicago, Houston, Dallas, Austin, San Antonio, Kansas City, Minneapolis, Saint Louis, St Louis, New Orleans, Nashville, Milwaukee = America/Chicago
Winnipeg = America/Winnipeg
Mexico City, Guadalajara = America/Mexico_City
Monterrey = America/Monterrey
Denver, Salt Lake City, Albuquerque = America/Denver
Calgary, Edmonton = America/Edmonton
Phoenix = America/Phoenix
Los Angeles, LA, San Francisco, San Jose, Seattle, Portland, San Diego, Las Vegas, Sacramento, Silicon Valley = America/Los_Angeles
Vancouver = America/Vancouver
Anchorage = America/Anchorage
Honolulu, Hawaii = Pacific/Honolulu
Havana = America/Havana
Kingston = America/Jamaica
Panama, Panama City = America/Panama
San José, Costa Rica = America/Costa_Rica
Guatemala City = America/Guatemala
Bogotá, Medellín = America/Bogota
Lima = America/Lima
Quito, Guayaquil = America/Guayaquil
Caracas = America/Caracas
Santiago = America/Santiago
Buenos Aires, Córdoba = America/Argentina/Buenos_Aires
Montevideo = America/Montevideo
Asunción = America/Asuncion
La Paz = America/La_Paz
São Paulo, Rio de Janeiro, Rio, Brasília, Belo Horizonte, Porto Alegre, Curitiba = America/Sao_Paulo
Recife, Fortaleza, Salvador = America/Recife
Manaus = America/Manaus
Lagos, Abuja, Ibadan = Africa/Lagos
Accra, Kumasi = Africa/Accra
Dakar = Africa/Dakar
Abidjan = Africa/Abidjan
Casablanca, Rabat, Marrakesh = Africa/Casablanca
Algiers = Africa/Algiers
Tunis = Africa/Tunis
Cairo, Alexandria = Africa/Cairo
Khartoum = Africa/Khartoum
Addis Ababa = Africa/Addis_Ababa
Nairobi, Mombasa = Africa/Nairobi
Kampala = Africa/Kampala
Dar es Salaam = Africa/Dar_es_Salaam
Kigali = Africa/Kigali
Kinshasa = Africa/Kinshasa
Luanda = Africa/Luanda
Lusaka = Africa/Lusaka
Harare = Africa/Harare
Johannesburg, Cape Town, Pretoria, Durban = Africa/Johannesburg
Dubai, Abu Dhabi = Asia/Dubai
Doha = Asia/Qatar
Riyadh, Jeddah, Mecca = Asia/Riyadh
Kuwait City = Asia/Kuwait
Manama = Asia/Bahrain
Muscat = Asia/Muscat
Tehran = Asia/Tehran
Baghdad = Asia/Baghdad
Jerusalem, Tel Aviv = Asia/Jerusalem
Amman = Asia/Amman
Beirut = Asia/Beirut
Karachi, Lahore, Islamabad = Asia/Karachi
Kabul = Asia/Kabul
Tashkent = Asia/Tashkent
Almaty = Asia/Almaty
Delhi, New Delhi, Mumbai, Bombay, Bangalore, Bengaluru, Chennai, Kolkata, Calcutta, Hyderabad, Pune, Ahmedabad = Asia/Kolkata
Kathmandu = Asia/Kathmandu
Dhaka = Asia/Dhaka
Colombo = Asia/Colombo
Yangon = Asia/Yangon
Bangkok = Asia/Bangkok
Hanoi, Ho Chi Minh City, Saigon = Asia/Ho_Chi_Minh
Phnom Penh = Asia/Phnom_Penh
Kuala Lumpur = Asia/Kuala_Lumpur
Singapore = Asia/Singapore
Jakarta = Asia/Jakarta
Bali, Denpasar = Asia/Makassar
Manila = Asia/Manila
Hong Kong = Asia/Hong_Kong
Macau = Asia/Macau
Taipei = Asia/Taipei
Beijing, Shanghai, Shenzhen, Guangzhou, Chengdu, Wuhan, Hangzhou = Asia/Shanghai
Ulaanbaatar = Asia/Ulaanbaatar
Seoul, Busan = Asia/Seoul
Tokyo, Osaka, Kyoto, Yokohama, Sapporo, Nagoya = Asia/Tokyo
Sydney, Canberra = Australia/Sydney
Melbourne = Australia/Melbourne
Brisbane = Australia/Brisbane
Adelaide = Australia/Adelaide
Perth = Australia/Perth
Darwin = Australia/Darwin
Hobart = Australia/Hobart
Auckland, Wellington, Christchurch = Pacific/Auckland
Suva, Fiji = Pacific/Fiji

UK, United Kingdom, Britain, Great Britain, England, Scotland, Wales, Northern Ireland = Europe/London
Ireland = Europe/Dublin
Portugal = Europe/Lisbon
France = Europe/Paris
Germany = Europe/Berlin
Netherlands, Holland = Europe/Amsterdam
Belgium = Europe/Brussels
Switzerland = Europe/Zurich
Austria = Europe/Vienna
Italy = Europe/Rome
Poland = Europe/Warsaw
Czechia, Czech Republic = Europe/Prague
Sweden = Europe/Stockholm
Norway = Europe/Oslo
Denmark = Europe/Copenhagen
Finland = Europe/Helsinki
Greece = Europe/Athens
Turkey, Türkiye = Europe/Istanbul
Ukraine = Europe/Kyiv
Iceland = Atlantic/Reykjavik
Japan = Asia/Tokyo
South Korea, Korea, Korea Republic = Asia/Seoul
China = Asia/Shanghai
India = Asia/Kolkata
Pakistan = Asia/Karachi
Bangladesh = Asia/Dhaka
Nepal = Asia/Kathmandu
Sri Lanka = Asia/Colombo
Thailand = Asia/Bangkok
Vietnam = Asia/Ho_Chi_Minh
Malaysia = Asia/Kuala_Lumpur
Philippines = Asia/Manila
Taiwan = Asia/Taipei
Israel = Asia/Jerusalem
UAE, United Arab Emirates = Asia/Dubai
Qatar = Asia/Qatar
Saudi Arabia = Asia/Riyadh
Iran = Asia/Tehran
Nigeria = Africa/Lagos
Ghana = Africa/Accra
Kenya = Africa/Nairobi
Egypt = Africa/Cairo
Morocco = Africa/Casablanca
South Africa = Africa/Johannesburg
New Zealand = Pacific/Auckland
Colombia = America/Bogota
Peru = America/Lima
Argentina = America/Argentina/Buenos_Aires
Uruguay = America/Montevideo

UTC, GMT, Z, Zulu = UTC
ET, EST, EDT, Eastern = America/New_York
CT, CST, CDT, Central = America/Chicago
MT, MST, MDT, Mountain = America/Denver
PT, PST, PDT, Pacific = America/Los_Angeles
BST = Europe/London
CET, CEST = Europe/Paris
EET, EEST = Europe/Athens
IST = Asia/Kolkata
JST = Asia/Tokyo
KST = Asia/Seoul
SGT = Asia/Singapore
AEST, AEDT = Australia/Sydney
NZST, NZDT = Pacific/Auckland
`;
// The short names each stand for the clock of a place, so summer time follows by itself:
// 15:00 ET is New York's 15:00, in winter or in summer.

/** What is written, folded for looking up: lower case, without accents, full stops or apostrophes. */
export function foldPlace(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[.'’]/g, "")
    .replace(/[\s_-]+/g, " ")
    .trim();
}

let built: Map<string, string> | null = null;

/** Every name the table knows, folded, with its zone. */
export function knownPlaces(): Map<string, string> {
  if (built) return built;
  built = new Map();
  for (const line of PLACES.split("\n")) {
    const at = line.lastIndexOf("=");
    if (at < 0) continue;
    const zone = line.slice(at + 1).trim();
    for (const name of line.slice(0, at).split(",")) if (name.trim()) built.set(foldPlace(name), zone);
  }
  return built;
}
