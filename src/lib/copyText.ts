/** Copies text. The modern way needs https and a permission, so the older way is used where that is refused, such as on a phone in the shop's Wi-Fi. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = document.createElement('textarea');
    box.value = text;
    box.setAttribute('readonly', '');
    box.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.append(box);
    box.select();
    box.setSelectionRange(0, text.length);
    const done = document.execCommand('copy');
    box.remove();
    return done;
  }
}
