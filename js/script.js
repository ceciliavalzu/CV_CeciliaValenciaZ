// script.js - versión robusta para generar PDF (html2pdf + fallback)
// Requisitos: cargar antes https://unpkg.com/html2pdf.js@0.10.1/dist/html2pdf.bundle.min.js

(function () {
  // --- utilidades ---
  function log(...args) { console.log('[PDF]', ...args); }
  function warn(...args) { console.warn('[PDF]', ...args); }
  function err(...args) { console.error('[PDF]', ...args); }

  function waitForLib(checkFn, timeout = 8000) {
    return new Promise((resolve, reject) => {
      const start = Date.now();
      (function poll() {
        try { if (checkFn()) return resolve(); } catch (e) {}
        if (Date.now() - start > timeout) return reject(new Error('timeout librería')); 
        requestAnimationFrame(poll);
      })();
    });
  }

  function waitForImages(parent, timeout = 8000) {
    return new Promise((resolve) => {
      const imgs = Array.from((parent || document).querySelectorAll('img'));
      if (!imgs.length) return resolve();
      let loaded = 0;
      const deadline = Date.now() + timeout;
      imgs.forEach(img => {
        if (img.complete) { loaded++; }
        else {
          img.addEventListener('load', () => { loaded++; }, { once: true });
          img.addEventListener('error', () => { loaded++; warn('image error', img.src); }, { once: true });
        }
      });
      (function check() {
        if (loaded >= imgs.length) return resolve();
        if (Date.now() > deadline) return resolve();
        requestAnimationFrame(check);
      })();
    });
  }

  // Fuerza atributo crossorigin en imágenes externas y fuerza recarga pequeña
  function ensureImagesCORS(parent) {
    const imgs = Array.from((parent || document).querySelectorAll('img'));
    imgs.forEach(img => {
      try {
        const url = new URL(img.src, location.href);
        if (url.origin !== location.origin) {
          img.crossOrigin = 'anonymous';
          const current = img.src;
          // Forzar recarga segura
          img.src = '';
          setTimeout(() => { img.src = current; }, 60);
        }
      } catch (e) {
        warn('skip cors for', img.src, e);
      }
    });
  }

  // --- generadores ---
  async function generateWithHtml2pdf(element, opt) {
    try {
      await html2pdf().set(opt).from(element).save();
      log('Generado con html2pdf');
      return true;
    } catch (e) {
      err('html2pdf fallo', e);
      return false;
    }
  }

  async function fallbackHtml2canvasJsPDF(element, filename = 'CV_Cecilia_Valencia_Z.pdf') {
    try {
      if (typeof html2canvas === 'undefined' || typeof jsPDF === 'undefined') {
        throw new Error('html2canvas/jsPDF no disponibles');
      }
      log('Usando fallback html2canvas + jsPDF');
      const canvas = await html2canvas(element, { scale: Math.min(2, Math.max(1, window.devicePixelRatio || 1)), useCORS: true, allowTaint: false, scrollY: 0 });
      const imgData = canvas.toDataURL('image/jpeg', 0.95);
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pxToMm = px => px * 25.4 / 96;
      const imgWmm = pxToMm(canvas.width);
      const imgHmm = pxToMm(canvas.height);
      const margin = 10;
      const maxW = 210 - margin * 2;
      const maxH = 297 - margin * 2;
      const ratio = Math.min(maxW / imgWmm, maxH / imgHmm);
      const w = imgWmm * ratio;
      const h = imgHmm * ratio;
      pdf.addImage(imgData, 'JPEG', margin, margin, w, h);
      pdf.save(filename);
      log('Generado con fallback');
      return true;
    } catch (e) {
      err('Fallback fallo', e);
      return false;
    }
  }

  // --- flujo principal ---
  window.downloadPDF = async function downloadPDF(options = {}) {
    const element = document.getElementById('pdf-content') || document.querySelector('.container-lg');
    const btn = document.querySelector('#downloadBtn') || document.querySelector('.btn-download');

    if (!element) { err('Elemento #pdf-content no encontrado'); return; }

    try {
      if (btn) { btn.classList.add('loading'); btn.setAttribute('disabled', ''); btn.setAttribute('aria-busy', 'true'); }

      // 1) preparar imágenes para evitar canvas taint
      ensureImagesCORS(element);
      await waitForImages(element, 8000);
      await new Promise(r => setTimeout(r, 150));

      // 2) esperar librerías (no bloquear si timeout)
      try { await waitForLib(() => typeof html2pdf !== 'undefined', 3000); log('html2pdf presente'); } catch (e) { warn('html2pdf no presente o tarda'); }
      try { await waitForLib(() => typeof html2canvas !== 'undefined', 3000); log('html2canvas presente'); } catch (e) { warn('html2canvas no presente'); }
      try { await waitForLib(() => typeof jsPDF !== 'undefined', 3000); log('jsPDF presente'); } catch (e) { warn('jsPDF no presente'); }

      // 3) opciones razonables
      const defaultOpt = {
        margin: [10, 10, 10, 10],
        filename: 'CV_Cecilia_Valencia_Z.pdf',
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: {
          scale: Math.min(2, Math.max(1, window.devicePixelRatio || 1)),
          useCORS: true,
          allowTaint: false,
          scrollY: 0,
          // width se ajusta automáticamente; opcional: width: Math.round((210-20)*(96/25.4))
        },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
      };
      const opt = Object.assign({}, defaultOpt, options);

      // 4) intentar html2pdf si está disponible
      if (typeof html2pdf !== 'undefined') {
        const ok = await generateWithHtml2pdf(element, opt);
        if (ok) return;
      } else {
        warn('html2pdf indefinido, se usará fallback si es posible');
      }

      // 5) fallback
      const okFallback = await fallbackHtml2canvasJsPDF(element, opt.filename || defaultOpt.filename);
      if (!okFallback) {
        err('No se pudo generar el PDF con ninguno de los métodos disponibles');
      }
    } finally {
      if (btn) { btn.classList.remove('loading'); btn.removeAttribute('disabled'); btn.removeAttribute('aria-busy'); }
    }
  };

  // --- enlazar botón si existe ---
  document.addEventListener('DOMContentLoaded', () => {
    const btn = document.getElementById('downloadBtn') || document.querySelector('.btn-download');
    if (btn && !btn.getAttribute('data-bound')) {
      btn.addEventListener('click', () => window.downloadPDF());
      btn.setAttribute('data-bound', '1');
    }
  });
})();
