/**
 * 弹窗焦点圈禁（照片相册 / 私人信笺共用）。
 *
 * V9.3 外部审查复现：独立 Lite 打开相册或信件后，按 Tab 会跑到弹窗背后的
 * 星星与照片卡片上；焦点离开弹窗后 Esc 也不可靠。弹窗必须把键盘焦点留在
 * 自己内部，关闭时再把焦点还给打开它的那个按钮。
 */
const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  'object',
  'embed',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]',
].join(', ');

function isVisible(element) {
  if (!element || element.hidden) return false;
  if (element.closest('[hidden], [inert]')) return false;
  if (element.getAttribute('aria-hidden') === 'true') return false;
  const style = window.getComputedStyle(element);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  return element.getClientRects().length > 0;
}

export function focusableWithin(root) {
  if (!root) return [];
  return Array.from(root.querySelectorAll(FOCUSABLE_SELECTOR)).filter(isVisible);
}

/**
 * 在弹窗根节点的 keydown 里调用。Tab / Shift+Tab 在首尾之间循环；
 * 如果焦点已经跑到弹窗外，下一次 Tab 会先被拉回弹窗内部。
 * 返回 true 表示已经接管并阻止了默认行为。
 */
export function trapTabKey(root, event) {
  if (event.key !== 'Tab') return false;
  const items = focusableWithin(root);
  if (!items.length) {
    event.preventDefault();
    return true;
  }
  const active = document.activeElement;
  const index = items.indexOf(active);
  if (event.shiftKey) {
    if (index <= 0) {
      event.preventDefault();
      items[items.length - 1].focus({ preventScroll: true });
      return true;
    }
    return false;
  }
  if (index === -1 || index === items.length - 1) {
    event.preventDefault();
    items[0].focus({ preventScroll: true });
    return true;
  }
  return false;
}