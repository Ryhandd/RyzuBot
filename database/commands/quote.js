const QUOTES = [
  "Mulai dari yang kecil hari ini lebih baik daripada rencana besar yang ditunda terus.",
  "Capek itu wajar. Istirahat dulu, baru lanjut lagi.",
  "Kamu tidak harus cepat, yang penting tidak berhenti.",
  "Gagal sekali bukan berarti gagal selamanya. Coba lagi dengan cara yang beda.",
  "Bandingkan dirimu dengan dirimu yang kemarin, bukan dengan orang lain.",
  "Hal yang sulit hari ini akan jadi cerita yang kamu banggakan nanti.",
  "Disiplin membawamu sampai saat semangat sudah habis.",
  "Satu langkah kecil tetap mengubah posisimu.",
  "Tidak semua orang harus paham jalanmu. Cukup kamu yang yakin.",
  "Kalau takut salah, kamu tidak akan pernah belajar.",
  "Kesempatan sering datang ke orang yang sudah bersiap.",
  "Jangan tunggu sempurna untuk memulai. Mulai dulu, rapikan sambil jalan.",
  "Doa tanpa usaha itu harapan, usaha tanpa doa itu melelahkan.",
  "Orang hebat pun pernah jadi pemula.",
  "Hari buruk hanya satu hari, bukan seluruh hidupmu.",
  "Yang kamu ulang setiap hari pelan-pelan membentuk masa depanmu.",
  "Berani bilang tidak juga bagian dari menjaga diri.",
  "Fokus ke hal yang bisa kamu ubah, lepaskan yang tidak bisa.",
  "Sabar bukan diam, tapi tetap berusaha sambil menunggu hasil.",
  "Hargai prosesmu, karena tidak ada orang lain yang menjalaninya."
]

module.exports = {
  name: "quote",
  alias: ["motivasi"],
  execute: async ({ reply }) => reply(`💬 _"${QUOTES[Math.floor(Math.random() * QUOTES.length)]}"_`)
}
