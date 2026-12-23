// Route the public pages.dev hostname to the same Worker, including its static assets.
export default {
  fetch(request, env) {
    return env.NOPUS.fetch(request);
  },
};
