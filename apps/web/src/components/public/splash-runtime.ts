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
        // Keep the modal in the top layer through the last pointer release,
        // even if another finger lands during the short manual dismissal.
        const held = new Set();
        let expired = false;
        const close = () => {
          expired = true;
          if (!held.size) dialog.close();
        };
        const dismiss = event => {
          event.preventDefault();
          event.stopPropagation();
          if (expired || dialog.classList.contains("closing")) return;
          dialog.classList.add("closing");
          clearTimeout(this.timer);
          this.timer = setTimeout(close, 180);
        };
        button.onpointerdown = e => {
          held.add(e.pointerId);
          button.setPointerCapture(e.pointerId);
        };
        button.onpointerup = button.onpointercancel = e => {
          held.delete(e.pointerId);
          // Keep the synthesized click inside the modal.
          if (expired && !held.size) this.timer = setTimeout(close, 0);
        };
        button.onclick = dismiss;
        dialog.oncancel = dismiss;
        dialog.showModal();
        this.timer = setTimeout(close, 3000);
      });
    }
    disconnectedCallback() { clearTimeout(this.timer); }
  });
}`;
