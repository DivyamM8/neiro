// Runs before the app paints, so a saved theme / accent colour never flashes the defaults.
try {
  if (localStorage.getItem("theme") === "dark") document.documentElement.classList.add("dark");
  var accent = localStorage.getItem("accent");
  if (accent && /^(rose|violet|ocean|mint|sunflower)$/.test(accent)) document.documentElement.dataset.accent = accent;
} catch {}
