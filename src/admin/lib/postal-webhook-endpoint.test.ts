import test from "node:test";
import assert from "node:assert/strict";
import { selectPostalWebhookEndpoint } from "./postal-webhook-endpoint";

test("uses the server-provided absolute callback URL unchanged", () => {
  assert.deepEqual(
    selectPostalWebhookEndpoint({
      token: "token_configured",
      path: "/postal/webhooks/token_configured",
      callback_url: "https://api.example.com/postal/webhooks/token_configured",
    }),
    {
      value: "https://api.example.com/postal/webhooks/token_configured",
      isPathOnly: false,
    },
  );
});

test("uses only the server-provided path when the callback URL is null", () => {
  assert.deepEqual(
    selectPostalWebhookEndpoint({
      token: "token_path_only",
      path: "/postal/webhooks/token_path_only",
      callback_url: null,
    }),
    { value: "/postal/webhooks/token_path_only", isPathOnly: true },
  );
});

test("does not construct a destination from a token alone", () => {
  assert.deepEqual(
    selectPostalWebhookEndpoint({
      token: "token_without_trusted_origin",
      callback_url: null,
    }),
    { value: "", isPathOnly: false },
  );
});
