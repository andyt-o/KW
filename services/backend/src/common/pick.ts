// Helpers that turn validated PATCH bodies into the field maps the services expect.
export function pickDefined<T extends object>(dto: T): Partial<T> {
  return Object.fromEntries(Object.entries(dto).filter(([, value]) => value !== undefined)) as Partial<T>;
}

export function hasFields(dto: object): boolean {
  return Object.values(dto).some((value) => value !== undefined);
}
