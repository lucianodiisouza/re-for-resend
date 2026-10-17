import { defineRailway, github, project, service } from "railway/iac";
// This repository manages only its own resources in the environment. Other
// repositories export their own partial name.
// See https://docs.railway.com/infrastructure-as-code#multi-repo-projects
export const partial = "relay";

// Two environments: staging deploys the `staging` branch (relay-staging-9d07.up.railway.app), production
// deploys `main` (relay.tryre.dev). Changes go to staging first and reach main once staging is healthy.
// Variables (DATABASE_URL, PUBLIC_URL, store keys) are set in Railway, never here.
export default defineRailway((ctx) => {
  const production = ctx.isEnvironment("production");
  const relay = service("relay", {
    source: github("lucianodiisouza/re-relay", { branch: production ? "main" : "staging", checkSuites: false }),
    build: "npm run build",
    start: "npm start",
    healthcheck: "/health",
    healthcheckTimeout: 60,
    replicas: { "us-east4-eqdc4a": 1 },
    domains: production ? ["relay.tryre.dev"] : [],
  });

  return project("re-relay", {
    variables: { managed: false },
    resources: [relay],
  });
});
