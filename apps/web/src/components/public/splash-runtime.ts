// Static parser-time program. Restaurant settings are read only from the DOM.
export const splashRuntime = String.raw`if (!customElements.get("ordersawa-splash")) {
  const seenInMemory = new Set();
  customElements.define("ordersawa-splash", class extends HTMLElement {
    connectedCallback() {
      queueMicrotask(() => {
        const dialog = this.querySelector("dialog");
        if (!this.isConnected || !dialog || dialog.open) return;
        const key = this.dataset.sessionKey;
        try {
          if (sessionStorage.getItem(key)) return;
          sessionStorage.setItem(key, "1");
        } catch {
          if (seenInMemory.has(key)) return;
          seenInMemory.add(key);
        }
        const button = dialog.querySelector("button");
        const image = button.querySelector("img");
        if (image) {
          image.onerror = () => { image.hidden = true; button.querySelector("span").hidden = false; };
          image.src = image.dataset.src;
        }
        const close = () => {
          clearTimeout(this.timer);
          dialog.close();
        };
        const dismiss = event => {
          event.preventDefault();
          event.stopPropagation();
          if (dialog.classList.contains("closing")) return;
          dialog.classList.add("closing");
          clearTimeout(this.timer);
          this.timer = setTimeout(close, 180);
        };
        let held = false;
        let expired = false;
        button.onpointerdown = e => { held = true; button.setPointerCapture(e.pointerId); };
        button.onpointerup = () => {
          held = false;
          // Let the synthesized click consume the release before closing the dialog.
          if (expired) this.timer = setTimeout(close, 0);
        };
        button.onpointercancel = () => { held = false; if (expired) close(); };
        button.onclick = dismiss;
        dialog.oncancel = dismiss;
        dialog.showModal();
        this.timer = setTimeout(() => { expired = true; if (!held) close(); }, 3000);
      });
    }
    disconnectedCallback() { clearTimeout(this.timer); }
  });
}`;
