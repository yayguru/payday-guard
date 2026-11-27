// Hosted read-only demo of Payday Guard (Cloudflare Worker entry). Logic lives in demo.js.
import page from "../web/index.html";
import { handle } from "./demo.js";

export default {
  fetch: (request) => handle(request, page),
};
