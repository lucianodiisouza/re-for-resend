// Conventional Commits, checked on every pull request (.github/workflows/commits.yml).
// See CONTRIBUTING.md → Commits.
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [2, 'always', ['app', 'relay', 'web', 'ci', 'deps']],
    // Bodies are free-form (often Portuguese bullet lists with long lines).
    'body-max-line-length': [0],
    'footer-max-line-length': [0],
    'header-max-length': [2, 'always', 100],
    // Subjects may start with a name or acronym (EAS, iOS, TestFlight, RTDN).
    'subject-case': [0],
  },
};
