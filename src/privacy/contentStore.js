import { config } from '../config.js';

/**
 * 解锁后的私密内容在内存里的唯一存放点。
 * 默认公开演示构建没有私密包，这里始终是 null，所有读取都回退到 config。
 */
let privateContent = null;

export function setPrivateContent(content) {
  if (!content?.photos?.length) throw new Error('私密内容缺少照片');
  privateContent = content;
  if (content.letter) {
    // Letter / UI / Lite 原本都读取 config.letter；解锁后统一换成私密信件，
    // 默认模板信件只是一份占位文本，不会出现在私密包里。
    config.letter = { ...config.letter, ...content.letter, enabled: content.letter.enabled !== false };
  }
}

export function getPrivateContent() {
  return privateContent;
}

export function hasPrivateContent() {
  return Boolean(privateContent?.photos?.length);
}