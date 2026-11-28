import type { PostalWebhookUrlResponse } from "./postal-queries";

const responseString = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";

// A missing absolute URL is an explicit server-side trust decision. Keep that
// decision intact by falling back only to the path returned by the server.
export const selectPostalWebhookEndpoint = (
  response?: PostalWebhookUrlResponse | null,
) => {
  const callbackUrl = responseString(response?.callback_url);

  if (callbackUrl) {
    return { value: callbackUrl, isPathOnly: false };
  }

  const path = responseString(response?.path);
  return { value: path, isPathOnly: Boolean(path) };
};
