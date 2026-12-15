try { const t = localStorage.getItem('mr-theme'); if (t === 'dark' || t === 'light') document.documentElement.dataset.theme = t; } catch { }
