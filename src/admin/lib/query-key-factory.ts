// The query-key shape the dashboard uses for every resource (its own
// `queryKeysFactory` is not part of the public exports), so Postal keys behave
// like core keys: invalidating `lists()` or `details()` reaches every variant.
export const queryKeysFactory = <const TScope extends string>(scope: TScope) => {
  const all = [scope] as const

  return {
    all,
    lists: () => [...all, "list"] as const,
    list: (query?: object) => [...all, "list", { query }] as const,
    details: () => [...all, "detail"] as const,
    detail: (id: string, query?: object) =>
      [...all, "detail", id, { query }] as const,
  }
}
