# AAX Neo-Brutalist Arcade — Design System Guide

Dokumentasi lengkap sistem desain **Neo-Brutalist Arcade** (mendukung **Dark Mode** & **Light Mode**) yang dipakai pada proyek ini. File ini bisa langsung dipakai sebagai referensi developer maupun di-paste sebagai panduan untuk menerapkan desain yang sama ke website lain (HTML/CSS murni, React, Next.js, Vue, Laravel, Tailwind, dll.).

---

## 1. Karakter Visual & Filosofi Desain

- **Gaya Utama:** Playful Neo-Brutalist Arcade (border tebal `2px–3px`, sudut membulat besar `14px–24px`, dan *hard drop shadow* tanpa blur `0 4px 0`).
- **Dua Mode Tema:**
  - **Dark Arcade (Default):** Biru malam pekat (`#080f1e`), panel navy (`#101c33`), aksen emas arcade (`#ffc533`) & biru langit (`#38bdf8`).
  - **Light Arcade (`body.aax-light`):** Biru awan lembut (`#eef5fd`), panel putih bersih (`#ffffff`), border navy pekat (`#0a1f3d`), header langit biru cerah (`#2b8cff → #0e72e6`) dengan awan pixel putih.
- **Elemen Ciri Khas:**
  1. **Sky Stage Header** (`.aax-sky`) dengan gradien langit, awan pixel murni CSS (`.aax-pixel-cloud`), dan strip papan catur di tepi bawah.
  2. **Floating Capsule Pills** (`.aax-pill`) untuk Brand, Navigasi, Status, Toggle Tema, & Tombol Aksi.
  3. **Hero Typography 3D** (`.aax-hero-title` & `.aax-gold-title`) + stiker pixel miring (`.aax-sticker`).
  4. **Arcade 3D Gold Button** (`.aax-btn-gold`) dengan bevel bawah (`inset 0 -5px 0`) dan efek tekan (`translateY(2px)`).
  5. **LIVE Ticker Bar** (`.aax-ticker` + `.aax-live-badge` berkedip).
  6. **Dot-Grid Canvas** (`.rage-grid-bg`) untuk area konten utama.

---

## 2. Tipografi (Google Fonts)

Tambahkan `<link>` berikut di dalam `<head>` HTML:

```html
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link
  href="https://fonts.googleapis.com/css2?family=DotGothic16&family=Geist+Mono:wght@500;700&family=Jersey+10&family=JetBrains+Mono:wght@400;500;600;700&family=M+PLUS+Rounded+1c:wght@400;500;700;800;900&display=swap"
  rel="stylesheet"
/>
```

| Peran | Font Family | Penggunaan |
|---|---|---|
| `--font-sans` | `"M PLUS Rounded 1c", sans-serif` | Body text, judul, tombol, navigasi (berat `500–900`) |
| `--font-mono` | `"Geist Mono", "JetBrains Mono", monospace` | Angka statistik, kode, log, tabel data |
| `--pixel` | `"DotGothic16", monospace` | Badge, pixel tag, label `LIVE`, micro-label |
| `--pixel-display` | `"Jersey 10", "DotGothic16", monospace` | Stiker retro, label highlight besar |

---

## 3. Palet Warna (CSS Variables)

| Token | Dark Mode (Default) | Light Mode (`body.aax-light`) | Kegunaan |
|---|---|---|---|
| `--bg` | `#080f1e` | `#eef5fd` | Background halaman utama |
| `--paper` | `#101c33` | `#ffffff` | Card, modal, pill, panel utama |
| `--well` | `#0b1426` | `#f3f8fe` | Input, textarea, kotak sub-panel |
| `--ink` | `#e8f1ff` | `#0a1f3d` | Teks utama (kontras tinggi) |
| `--ink-2` | `#9db4d8` | `#2a3f60` | Teks sekunder / subjudul |
| `--muted` | `#6983aa` | `#52657f` | Placeholder / label redup |
| `--outline` | `#02060d` | `#0a1f3d` | Hard shadow & outline tombol |
| `--border-ink` | `#2c4a7c` | `#0a1f3d` | Border utama card & input |
| `--line` / `--line-2` | `#1e3256` / `#2c4a7c` | `#d5e2f1` / `#b6c9e2` | Divider & pola dot-grid |
| `--gold` | `#ffc533` | `#ffc533` | Tombol aksi utama & highlight |
| `--gold-hover` | `#ffd04f` | `#ffd04f` | Hover tombol emas |
| `--gold-deep` | `#d9960a` | `#d9960a` | Bevel 3D tombol emas |
| `--sky` / `--sky-2` | `#1d8cf8` / `#38bdf8` | `#0e72e6` / `#2b8cff` | Aksen biru langit & focus ring |
| `--green` / `--green-ink` / `--green-tint` | `#22c55e` / `#6ee7b7` / `#0d2b22` | `#17b34d` / `#0a6b2b` / `#ddf6e5` | Status sukses / aktif |
| `--purple` / `--purple-ink` / `--purple-tint` | `#a855f7` / `#d8b4fe` / `#23163b` | `#8b5cf6` / `#5324b8` / `#ebe3ff` | Aksen sekunder / badge khusus |
| `--red` / `--red-ink` / `--red-tint` | `#f43f5e` / `#fda4af` / `#331320` | `#f0364f` / `#a8102a` / `#ffe0e5` | Status error / bahaya |

---

## 4. Stylesheet Lengkap (Siap Copy-Paste)

Simpan sebagai `aax-theme.css` (bisa dipakai dengan maupun tanpa Tailwind CSS):

```css
/* ============================================================================
   AAX NEO-BRUTALIST ARCADE DESIGN SYSTEM (DARK & LIGHT MODES)
   ============================================================================ */

:root {
  color-scheme: dark;
  --font-sans: "M PLUS Rounded 1c", "Segoe UI", ui-sans-serif, system-ui, -apple-system, sans-serif;
  --font-mono: "Geist Mono", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
  --pixel: "DotGothic16", "M PLUS Rounded 1c", monospace;
  --pixel-display: "Jersey 10", "DotGothic16", monospace;

  /* Dark Arcade Palette (Default) */
  --bg: #080f1e;
  --paper: #101c33;
  --well: #0b1426;
  --ink: #e8f1ff;
  --ink-2: #9db4d8;
  --muted: #6983aa;
  --outline: #02060d;
  --border-ink: #2c4a7c;
  --line: #1e3256;
  --line-2: #2c4a7c;

  --sky: #1d8cf8;
  --sky-2: #38bdf8;
  --sky-deep: #040a14;
  --sky-tint: #132747;
  --sky-soft: #38bdf8;

  --gold: #ffc533;
  --gold-hover: #ffd04f;
  --gold-deep: #d9960a;
  --gold-ink: #ffe082;
  --gold-tint: #2b2312;

  --green: #22c55e;
  --green-ink: #6ee7b7;
  --green-tint: #0d2b22;

  --purple: #a855f7;
  --purple-ink: #d8b4fe;
  --purple-tint: #23163b;

  --red: #f43f5e;
  --red-ink: #fda4af;
  --red-tint: #331320;
}

body.aax-light {
  color-scheme: light;
  --bg: #eef5fd;
  --paper: #ffffff;
  --well: #f3f8fe;
  --ink: #0a1f3d;
  --ink-2: #2a3f60;
  --muted: #52657f;
  --outline: #0a1f3d;
  --border-ink: #0a1f3d;
  --line: #d5e2f1;
  --line-2: #b6c9e2;

  --sky: #0e72e6;
  --sky-2: #2b8cff;
  --sky-deep: #0a56b4;
  --sky-tint: #dcebff;
  --sky-soft: #7fd0ff;

  --gold: #ffc533;
  --gold-hover: #ffd04f;
  --gold-deep: #d9960a;
  --gold-ink: #7a4d00;
  --gold-tint: #fff0c7;

  --green: #17b34d;
  --green-ink: #0a6b2b;
  --green-tint: #ddf6e5;

  --purple: #8b5cf6;
  --purple-ink: #5324b8;
  --purple-tint: #ebe3ff;

  --red: #f0364f;
  --red-ink: #a8102a;
  --red-tint: #ffe0e5;
}

body {
  background-color: var(--bg);
  color: var(--ink);
  font-family: var(--font-sans);
  font-weight: 500;
  transition: background-color 0.15s ease, color 0.15s ease;
}

::selection {
  background-color: #ffc533;
  color: #0a1f3d;
}

/* Custom Arcade Scrollbar */
::-webkit-scrollbar {
  width: 10px;
  height: 10px;
}
::-webkit-scrollbar-track {
  background: var(--well);
  border-left: 2px solid var(--border-ink);
}
::-webkit-scrollbar-thumb {
  background: #ffc533;
  border-radius: 9999px;
  border: 2px solid #040a14;
}
::-webkit-scrollbar-thumb:hover {
  background: #38bdf8;
}

/* Sky Gradient Header Stage */
.aax-sky {
  position: relative;
  background: linear-gradient(180deg, #0d2347 0%, #091832 58%, #071226 100%);
  border-bottom: 3px solid var(--border-ink);
  overflow: hidden;
}
body.aax-light .aax-sky {
  background: linear-gradient(180deg, #2b8cff 0%, #0e72e6 72%);
  border-bottom: 3px solid #0a1f3d;
}
.aax-sky::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 14px;
  background: repeating-linear-gradient(90deg, #1e3a6e 0 14px, transparent 14px 28px);
  opacity: 0.45;
  pointer-events: none;
}
body.aax-light .aax-sky::after {
  background: repeating-linear-gradient(90deg, #0a56b4 0 14px, transparent 14px 28px);
}

/* Pure CSS Pixel Cloud */
.aax-pixel-cloud {
  position: absolute;
  width: 12px;
  height: 12px;
  background: #1c3664;
  opacity: 0.65;
  pointer-events: none;
  box-shadow:
    12px 0 0 #1c3664, 24px 0 0 #1c3664, 36px 0 0 #1c3664,
    -12px 12px 0 #1c3664, 0 12px 0 #1c3664, 12px 12px 0 #1c3664, 24px 12px 0 #1c3664, 36px 12px 0 #1c3664, 48px 12px 0 #1c3664,
    -12px 24px 0 #13264a, 0 24px 0 #13264a, 12px 24px 0 #13264a, 24px 24px 0 #13264a, 36px 24px 0 #13264a, 48px 24px 0 #13264a;
}
body.aax-light .aax-pixel-cloud {
  background: #ffffff;
  opacity: 0.92;
  box-shadow:
    12px 0 0 #ffffff, 24px 0 0 #ffffff, 36px 0 0 #ffffff,
    -12px 12px 0 #ffffff, 0 12px 0 #ffffff, 12px 12px 0 #ffffff, 24px 12px 0 #ffffff, 36px 12px 0 #ffffff, 48px 12px 0 #ffffff,
    -12px 24px 0 #e3f0ff, 0 24px 0 #e3f0ff, 12px 24px 0 #e3f0ff, 24px 24px 0 #e3f0ff, 36px 24px 0 #e3f0ff, 48px 24px 0 #e3f0ff;
}

/* Surfaces: Pill, Card, Well */
.aax-pill {
  background: var(--paper);
  color: var(--ink);
  border: 3px solid var(--border-ink);
  border-radius: 999px;
  box-shadow: 0 4px 0 var(--outline);
}
.aax-card {
  background: var(--paper);
  color: var(--ink);
  border: 3px solid var(--border-ink);
  border-radius: 20px;
  box-shadow: 0 4px 0 var(--outline);
}
.aax-well {
  background: var(--well);
  color: var(--ink);
  border: 2px solid var(--border-ink);
  border-radius: 14px;
}

/* Badges, Stickers & Hero Typography */
.aax-pixel-tag {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-family: var(--pixel);
  font-size: 0.76rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  background: #ffc533;
  color: #0a1f3d;
  border: 3px solid var(--outline);
  border-radius: 8px;
  padding: 0.2rem 0.65rem;
  box-shadow: 4px 4px 0 var(--outline);
}
.aax-hero-title {
  color: #ffffff;
  font-weight: 900;
  letter-spacing: -0.01em;
  text-shadow: 0 4px 0 var(--sky-deep);
}
.aax-gold-title {
  color: #ffc533;
  font-weight: 900;
  text-shadow: 0 4px 0 #b87c04, 0 4px 0 var(--sky-deep);
}
.aax-sticker {
  display: inline-block;
  font-family: var(--pixel-display);
  font-size: 1.25rem;
  line-height: 1;
  letter-spacing: 0.04em;
  background: #38bdf8;
  color: #040a14;
  border: 3px solid var(--outline);
  border-radius: 10px;
  padding: 0.25rem 0.65rem;
  box-shadow: 5px 5px 0 var(--outline);
  transform: rotate(-2deg);
}
body.aax-light .aax-sticker {
  background: #ffffff;
  color: #0a1f3d;
}

/* Arcade 3D Gold Button */
.aax-btn-gold {
  background: #ffc533;
  color: #0a1f3d;
  border: 3px solid var(--outline);
  border-radius: 16px;
  font-weight: 900;
  cursor: pointer;
  box-shadow: inset 0 -5px 0 #d9960a, 0 4px 0 var(--outline);
  transition: transform 0.08s ease, background-color 0.12s ease, box-shadow 0.08s ease;
}
.aax-btn-gold:hover:not(:disabled) {
  background: #ffd04f;
}
.aax-btn-gold:active:not(:disabled) {
  transform: translateY(2px);
  box-shadow: inset 0 -2px 0 #d9960a, 0 2px 0 var(--outline);
}

/* Ticker Bar & Live Badge */
.aax-ticker {
  background: #040a14;
  color: #ffffff;
  border-bottom: 3px solid var(--border-ink);
}
body.aax-light .aax-ticker {
  background: #0a1f3d;
  border-bottom: 3px solid #0a1f3d;
}
.aax-live-badge {
  font-family: var(--pixel);
  background: #f0364f;
  color: #ffffff;
  border: 2px solid #ffffff;
  border-radius: 6px;
  padding: 0.1rem 0.5rem;
  font-size: 0.72rem;
  letter-spacing: 0.08em;
  animation: aax-blink 1.6s steps(1) infinite;
}
@keyframes aax-blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.45; }
}

/* Form Controls */
.aax-input,
.aax-theme input:not([type="checkbox"]):not([type="radio"]),
.aax-theme textarea,
.aax-theme select {
  background-color: var(--well);
  color: var(--ink);
  border: 2.5px solid var(--border-ink);
  border-radius: 12px;
  font-weight: 700;
}
.aax-input:focus,
.aax-theme input:not([type="checkbox"]):not([type="radio"]):focus,
.aax-theme textarea:focus,
.aax-theme select:focus {
  outline: none;
  border-color: var(--sky-2);
  box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.35);
}

/* Modal Sheet */
.aax-modal,
.aax-theme [role="dialog"] {
  background-color: var(--paper);
  border: 3px solid var(--border-ink);
  border-radius: 24px;
  box-shadow: 0 8px 0 var(--outline);
}

/* Dot-Grid Background */
.rage-grid-bg {
  background-color: var(--bg);
  background-image: radial-gradient(var(--line-2) 1.25px, transparent 1.25px);
  background-size: 22px 22px;
}
```

---

## 5. Blueprint Struktur Halaman (HTML / JSX)

```html
<body class="aax-theme">
  <!-- 1. SKY STAGE HEADER -->
  <section class="aax-sky" style="padding: 16px 24px 32px;">
    <div class="aax-pixel-cloud" style="top: 24px; left: 8%;"></div>
    <div class="aax-pixel-cloud" style="top: 56px; right: 14%;"></div>

    <!-- Floating Pill Topbar -->
    <header style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
      <a href="/" class="aax-pill" style="padding:8px 16px; display:inline-flex; align-items:center; gap:10px; font-weight:900;">
        <span>BRAND</span><span style="color:var(--sky-2);">NAME</span>
      </a>

      <nav class="aax-pill" style="padding:6px; display:flex; gap:6px;">
        <a href="#home" style="padding:6px 14px; border-radius:999px; background:var(--gold); color:#0a1f3d; font-weight:900;">Home</a>
        <a href="#products" style="padding:6px 14px; border-radius:999px;">Products</a>
        <a href="#about" style="padding:6px 14px; border-radius:999px;">About</a>
      </nav>

      <button id="themeToggle" class="aax-pill" style="padding:8px 14px; font-weight:800; cursor:pointer;">
        Toggle Mode
      </button>
    </header>

    <!-- Compact Hero -->
    <div style="margin-top:28px;">
      <span class="aax-pixel-tag">ARCADE EDITION</span>
      <h1 class="aax-hero-title" style="font-size:2.5rem; margin:12px 0 8px;">
        Judul <span class="aax-gold-title">Utama Website</span>
      </h1>
      <span class="aax-sticker">NEW UPDATE!</span>
      <div style="margin-top:20px;">
        <button class="aax-btn-gold" style="padding:12px 24px; font-size:1rem;">Mulai Sekarang</button>
      </div>
    </div>
  </section>

  <!-- 2. LIVE TICKER BAR -->
  <div class="aax-ticker" style="padding:10px 24px; display:flex; align-items:center; gap:12px;">
    <span class="aax-live-badge">LIVE</span>
    <span style="font-size:0.875rem; font-weight:700;">Status atau pengumuman singkat berjalan di sini...</span>
  </div>

  <!-- 3. MAIN CONTENT (DOT-GRID) -->
  <main class="rage-grid-bg" style="padding:32px 24px; min-height:60vh;">
    <div class="aax-card" style="padding:24px; max-width:960px; margin:0 auto;">
      <h2 style="font-weight:900; margin-bottom:12px;">Judul Section</h2>
      <div class="aax-well" style="padding:16px;">
        Konten atau form di dalam kotak well.
      </div>
    </div>
  </main>
</body>
```

---

## 6. Script Toggle Dark / Light Mode

```js
// Inisialisasi dari localStorage
const saved = localStorage.getItem('aax-theme-mode');
if (saved === 'light') document.body.classList.add('aax-light');

// Toggle saat tombol diklik
function toggleAaxTheme() {
  const isLight = document.body.classList.toggle('aax-light');
  localStorage.setItem('aax-theme-mode', isLight ? 'light' : 'dark');
}
```

---

## 7. Prompt Siap Pakai (Untuk AI / Agent di Proyek Website Lain)

Jika ingin langsung meminta AI menerapkan desain ini di website lain, cukup sertakan file `AAX-DESIGN-SYSTEM.md` ini dan kirim prompt berikut:

> *"Terapkan sistem desain dari file `AAX-DESIGN-SYSTEM.md` (AAX Neo-Brutalist Arcade — Dark & Light Mode) ke seluruh halaman website ini. Gunakan Google Fonts (`M PLUS Rounded 1c`, `DotGothic16`, `Jersey 10`, `Geist Mono`), CSS variables `:root` & `body.aax-light`, header `.aax-sky` dengan `.aax-pixel-cloud` + floating `.aax-pill` navbar, `.aax-ticker` + `.aax-live-badge`, background `.rage-grid-bg`, card `.aax-card` dengan border `3px` + hard shadow `0 4px 0`, tombol utama `.aax-btn-gold`, dan tombol switch Dark/Light mode yang tersimpan di `localStorage`."*
