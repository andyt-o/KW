// Translation lookup with named placeholders, typed so literal keys with placeholders must receive their params, and a visible fallback for missing keys. Imported by every component.
import { en, type MessageKey } from './en';

type PlaceholderName<S extends string> = S extends `${string}{${infer Name}}${infer Rest}` ? Name | PlaceholderName<Rest> : never;

type IsUnion<T, U = T> = T extends unknown ? ([U] extends [T] ? false : true) : never;

export type MessageParams = Record<string, string | number>;

export type TranslationArgs<K extends MessageKey> = IsUnion<K> extends false
  ? [PlaceholderName<(typeof en)[K]>] extends [never]
    ? [params?: undefined]
    : [params: { [Name in PlaceholderName<(typeof en)[K]>]: string | number }]
  : [params?: MessageParams];

const catalog: Record<string, string> = en;
const warned = new Set<string>();

export function isMessageKey(key: string): key is MessageKey {
  return Object.prototype.hasOwnProperty.call(catalog, key);
}

export function formatMessage(template: string, params?: MessageParams): string {
  if (!params) {
    return template;
  }
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}

export function t<K extends MessageKey>(key: K, ...args: TranslationArgs<K>): string {
  const template = catalog[key];
  if (template === undefined) {
    if (!warned.has(key)) {
      warned.add(key);
      console.warn(`Missing message key: ${key}`);
    }
    return key;
  }
  return formatMessage(template, args[0]);
}
