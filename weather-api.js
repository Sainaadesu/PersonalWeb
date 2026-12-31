// Weather requests use the key-free Open-Meteo API for non-commercial use.
const weatherDescriptions = {
  0: "Цэлмэг", 1: "Ихэнхдээ цэлмэг", 2: "Багавтар үүлтэй", 3: "Үүлэрхэг",
  45: "Манантай", 48: "Хяруу үүсэх манантай",
  51: "Шиврээ бороо", 53: "Дунд зэргийн шиврээ бороо", 55: "Их шиврээ бороо",
  56: "Хөлдөх шиврээ бороо", 57: "Их хөлдөх шиврээ бороо",
  61: "Бага зэргийн бороо", 63: "Дунд зэргийн бороо", 65: "Их бороо",
  66: "Хөлдөх бороо", 67: "Их хөлдөх бороо",
  71: "Бага зэргийн цас", 73: "Дунд зэргийн цас", 75: "Их цас", 77: "Мөхлөгт цас",
  80: "Түр зуурын бороо", 81: "Дунд зэргийн аадар", 82: "Хүчтэй аадар",
  85: "Түр зуурын цас", 86: "Хүчтэй цас",
  95: "Дуу цахилгаантай бороо", 96: "Мөндөртэй аадар", 99: "Хүчтэй мөндөртэй аадар"
};

function escapeWeatherText(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));
}

async function fetchCurrentWeather(city) {
  const query = String(city).trim();
  if (!query) throw new Error("Хотын нэрээ оруулна уу.");

  // GeoNames uses alternate spellings for some Mongolian cities.
  const localAliases = [
    { names: ["ulaanbaatar", "ulaan baatar", "ulan bator", "улаанбаатар", "уб"], query: "Ulan Bator", label: "Улаанбаатар" },
    { names: ["zuunharaa", "zuunkharaa", "dzüünharaa", "dzuunharaa", "зүүнхараа", "зүүн хараа"], query: "Dzuunharaa", label: "Зүүнхараа" },
    { names: ["darkhan", "darhan", "дархан"], query: "Darkhan", label: "Дархан" },
    { names: ["erdenet", "эрдэнэт"], query: "Erdenet", label: "Эрдэнэт" }
  ];
  const parts = query.split(",").map(part => part.trim());
  const qualifier = parts[1] || "";
  const alias = (!qualifier || /^(mn|mongolia|монгол)$/i.test(qualifier)) &&
    localAliases.find(item => item.names.includes(parts[0].toLowerCase()));
  const geocode = new URL("https://geocoding-api.open-meteo.com/v1/search");
  const params = { name: alias ? alias.query : parts[0], count: "10", language: "en", format: "json" };
  if (alias) params.countryCode = "MN";
  else if (/^[a-z]{2}$/i.test(qualifier)) params.countryCode = qualifier.toUpperCase();
  else if (qualifier) params.name = query;
  geocode.search = new URLSearchParams(params);
  const geoResponse = await fetch(geocode);
  if (!geoResponse.ok) throw new Error("Хот хайх үйлчилгээнд алдаа гарлаа. Дахин оролдоно уу.");
  const geo = await geoResponse.json();
  if (!Array.isArray(geo.results) || !geo.results.length) {
    throw new Error("Хот олдсонгүй. Хотын нэрээ шалгана уу.");
  }

  // Prefer populated places instead of nearby airports with similar names.
  const cities = geo.results.filter(place => /^PPL/.test(place.feature_code || ""));
  const candidates = cities.length ? cities : geo.results;
  const cityName = params.name.toLocaleLowerCase();
  const location = candidates.find(place => place.name.toLocaleLowerCase() === cityName) || candidates[0];
  const forecast = new URL("https://api.open-meteo.com/v1/forecast");
  forecast.search = new URLSearchParams({
    latitude: String(location.latitude),
    longitude: String(location.longitude),
    current: "temperature_2m,weather_code,wind_speed_10m",
    temperature_unit: "celsius",
    wind_speed_unit: "ms",
    timezone: "auto"
  });
  const weatherResponse = await fetch(forecast);
  if (!weatherResponse.ok) throw new Error("Цаг агаарын мэдээлэл авахад алдаа гарлаа.");
  const result = await weatherResponse.json();
  const current = result.current;
  if (!current || !Number.isFinite(current.temperature_2m) || !Number.isFinite(current.wind_speed_10m) || !Number.isFinite(current.weather_code)) {
    throw new Error("Цаг агаарын мэдээлэл дутуу байна.");
  }
  return {
    name: [alias ? alias.label : location.name, alias ? null : location.admin1, alias ? "Монгол" : location.country].filter(Boolean).filter((v, i, arr) => arr.indexOf(v) === i).join(", "),
    main: { temp: current.temperature_2m },
    weather: [{ description: weatherDescriptions[current.weather_code] || "Тодорхойгүй" }],
    wind: { speed: current.wind_speed_10m }
  };
}
