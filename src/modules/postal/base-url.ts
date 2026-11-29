export const isSafePostalBaseUrl = (value: string): boolean => {
  const candidate = value.trim()
  if (!candidate) {
    return false
  }
  if (/[\u0000-\u001f\u007f]/.test(candidate)) {
    return false
  }

  try {
    const url = new URL(candidate)
    if (
      (url.protocol !== "http:" && url.protocol !== "https:") ||
      url.username ||
      url.password
    ) {
      return false
    }

    // Comparing the normalized URL with its origin and path also catches an
    // empty query or fragment delimiter, which URL.search/URL.hash omit.
    return url.href === `${url.origin}${url.pathname}`
  } catch {
    return false
  }
}
