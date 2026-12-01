const axios = require("axios");

const ICON = {
    "Sunny": "☀️", "Clear": "🌙", "Partly cloudy": "⛅",
    "Cloudy": "☁️", "Overcast": "☁️", "Mist": "🌫️",
    "Rain": "🌧️", "Drizzle": "🌦️", "Thunder": "⛈️",
    "Snow": "🌨️", "Fog": "🌫️"
}

// Kode cuaca WMO (dipakai open-meteo)
const WMO = {
    0: "Cerah", 1: "Cerah berawan", 2: "Berawan sebagian", 3: "Mendung",
    45: "Berkabut", 48: "Kabut beku", 51: "Gerimis ringan", 53: "Gerimis", 55: "Gerimis lebat",
    61: "Hujan ringan", 63: "Hujan", 65: "Hujan lebat", 71: "Salju ringan", 73: "Salju", 75: "Salju lebat",
    80: "Hujan lokal ringan", 81: "Hujan lokal", 82: "Hujan lokal lebat",
    95: "Badai petir", 96: "Badai petir + es", 99: "Badai petir + es lebat"
}
const wmoIcon = (c) => c === 0 ? "☀️" : c <= 2 ? "⛅" : c === 3 ? "☁️" : c <= 48 ? "🌫️" : c <= 55 ? "🌦️" : c <= 65 || (c >= 80 && c <= 82) ? "🌧️" : c <= 77 ? "🌨️" : "⛈️"

async function fromWttr(q) {
    const d = (await axios.get(`https://wttr.in/${encodeURIComponent(q)}?format=j1`, { timeout: 10000 })).data
    const current = d.current_condition[0]
    const area = d.nearest_area[0]
    const desc = current.weatherDesc[0].value
    return {
        icon: Object.entries(ICON).find(([k]) => desc.includes(k))?.[1] || "🌡️",
        lokasi: area.areaName[0].value + ", " + area.country[0].value,
        suhu: current.temp_C, feels: current.FeelsLikeC, humid: current.humidity,
        wind: current.windspeedKmph, desc, uv: current.uvIndex
    }
}

async function fromOpenMeteo(q) {
    const geo = (await axios.get("https://geocoding-api.open-meteo.com/v1/search", { params: { name: q, count: 1, language: "id" }, timeout: 10000 })).data
    const loc = geo.results?.[0]
    if (!loc) throw new Error("kota tidak ditemukan")
    const w = (await axios.get("https://api.open-meteo.com/v1/forecast", {
        params: {
            latitude: loc.latitude, longitude: loc.longitude, timezone: "auto",
            current: "temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,uv_index"
        },
        timeout: 10000
    })).data.current
    return {
        icon: wmoIcon(w.weather_code),
        lokasi: [loc.name, loc.country].filter(Boolean).join(", "),
        suhu: Math.round(w.temperature_2m), feels: Math.round(w.apparent_temperature),
        humid: w.relative_humidity_2m, wind: Math.round(w.wind_speed_10m),
        desc: WMO[w.weather_code] || `Kode ${w.weather_code}`, uv: w.uv_index ?? "-"
    }
}

module.exports = {
    name: "cuaca",
    alias: ["weather"],
    fromWttr,
    fromOpenMeteo,

    execute: async ({ q, reply }) => {
        if (!q) return reply("Contoh: .cuaca Jakarta");

        let c
        try {
            c = await fromWttr(q)
        } catch (_) {
            try {
                c = await fromOpenMeteo(q)
            } catch (e) {
                return reply("❌ Gagal ambil data cuaca. Cek nama kotanya.")
            }
        }
        return reply(
            `${c.icon} *CUACA - ${c.lokasi.toUpperCase()}*\n\n` +
            `🌡️ Suhu: ${c.suhu}°C (Terasa ${c.feels}°C)\n` +
            `💧 Kelembaban: ${c.humid}%\n` +
            `💨 Angin: ${c.wind} km/h\n` +
            `☁️ Kondisi: ${c.desc}\n` +
            `☀️ UV Index: ${c.uv}`
        )
    }
};
