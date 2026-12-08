// The look before the first paint: the viewer's choice (ui.theme), else the device's. A file of
// its own, not an inline script, since a hosted room's page allows only its own scripts.
// ui/theme.svelte.ts keeps it current.
try {
  var t = localStorage.getItem('ui.theme');
  if (t !== 'light' && t !== 'dark') t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = t;
} catch (e) {}
