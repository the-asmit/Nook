/** Copy buttons ([data-copy]): copy the text and say so, briefly. */
export function initCopy() {
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-copy]")) {
    const status = button.parentElement?.querySelector<HTMLElement>("[data-copy-status]");
    button.addEventListener("click", () => {
      const text = button.dataset["copy"] ?? "";
      navigator.clipboard.writeText(text).then(
        () => {
          button.title = "Copied";
          if (status) status.textContent = "Copied to the clipboard";
          setTimeout(() => {
            button.title = "Copy";
            if (status) status.textContent = "";
          }, 2000);
        },
        () => {
          if (status) status.textContent = "The browser did not allow copying; select the text instead";
        },
      );
    });
  }
}
