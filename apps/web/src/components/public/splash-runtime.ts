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
        let awaitingClick = false;
        const close = () => {
          expired = true;
          if (!held.size && !awaitingClick) dialog.close();
        };
        const release = () => {
          clearTimeout(this.releaseTimer);
          awaitingClick = false;
          if (expired) close();
        };
        const dismiss = event => {
          event.preventDefault();
          event.stopPropagation();
          release();
          if (expired || dialog.classList.contains("closing")) return;
          dialog.classList.add("closing");
          clearTimeout(this.timer);
          this.timer = setTimeout(close, 180);
        };
        button.onpointerdown = e => {
          held.add(e.pointerId);
          button.setPointerCapture(e.pointerId);
        };
        button.onpointerup = e => {
          held.delete(e.pointerId);
          // A zero-delay task can run before the browser targets its click.
          // End on the click itself, with a fallback for drags that omit it.
          awaitingClick = true;
          clearTimeout(this.releaseTimer);
          this.releaseTimer = setTimeout(release, 180);
        };
        button.onpointercancel = e => {
          held.delete(e.pointerId);
          if (expired) close();
        };
        button.onclick = dismiss;
        dialog.oncancel = dismiss;
        dialog.showModal();
        this.timer = setTimeout(close, 3000);
      });
    }
    disconnectedCallback() { clearTimeout(this.timer); clearTimeout(this.releaseTimer); }
  });
}`;
