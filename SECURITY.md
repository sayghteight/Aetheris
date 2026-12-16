# Security Policy

Aetheria takes the security of its users and their writing projects seriously. This document describes which releases receive security updates and how to report security vulnerabilities.

## Supported Versions

Aetheria is currently in the `0.x` development series. Security support is limited to the latest published stable release.

| Version | Supported |
| ------- | --------- |
| 0.2.2   | :white_check_mark: |
| 0.2.3-beta.x | :x: |
| 0.2.1 and below | :x: |

### Support Policy

- **Latest stable release:** Receives security fixes and patches.
- **Beta and pre-release versions:** Provided for testing and evaluation. They are not covered by the security support policy.
- **Older releases:** No longer receive security updates. Users should upgrade to the latest stable release.
- **Development builds:** Not covered by this policy.

Security support automatically moves to the newest stable release when it is published.

Users running beta versions are encouraged to switch to the latest stable release when using Aetheria for important or sensitive writing projects.

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub Issues, Discussions, or pull requests.**

Instead, use GitHub's private vulnerability reporting feature:

[Report a vulnerability privately](https://github.com/sayghteight/Aetheris/security/advisories/new)

If private vulnerability reporting is unavailable, contact the repository maintainer through a private communication channel before sharing technical details.

### What to Include

When reporting a vulnerability, please provide as much of the following information as possible:

- **Affected version:** The Aetheria version where the vulnerability was discovered.
- **Operating system:** Windows, macOS, or Linux, including the relevant version.
- **Vulnerability description:** A clear explanation of the issue and its potential impact.
- **Reproduction steps:** Instructions to reproduce the vulnerability.
- **Proof of concept:** Screenshots, logs, or a minimal demonstration, when applicable.
- **Suggested mitigation:** If you have identified a possible fix, feel free to include it.

Please avoid including real manuscripts, private writing projects, credentials, personal information, or other sensitive user data in your report. Use synthetic examples whenever possible.

### Response Timeline

The maintainer aims to follow these response targets:

| Stage | Target |
| ----- | ------ |
| Initial acknowledgement | Within 3 business days |
| Initial assessment | Within 7 business days |
| Security fix | Depending on severity and complexity |
| Public disclosure | Coordinated with the reporter |

These are response targets, not guaranteed deadlines.

Critical vulnerabilities affecting user data or application security will receive priority.

### What Happens Next?

After receiving a report:

1. The vulnerability will be reviewed and its severity and impact assessed.
2. The maintainer may request additional information to reproduce or verify the issue.
3. If accepted, a fix will be developed and released as soon as reasonably possible.
4. The reporter will be notified when a fix or mitigation becomes available.
5. A public security advisory may be published after the vulnerability has been addressed.

If a report is declined, the reporter will receive an explanation whenever reasonably possible.

Reporters will be credited in the security advisory unless they prefer to remain anonymous.

## Scope

The following areas are considered within the scope of Aetheria's security policy:

- Application vulnerabilities affecting the desktop application.
- Unauthorized access to local application data or writing projects.
- Database security, including SQLite data handling.
- Import and export vulnerabilities involving supported document formats.
- Unsafe handling of user-provided files or content.
- Vulnerabilities in the application's update mechanism.
- Security issues involving the Rust backend, frontend, or application IPC.
- Sensitive information exposure, including unintended disclosure of user data.
- Vulnerabilities introduced by project dependencies or build infrastructure.

### Out of Scope

The following are generally outside the scope of this policy:

- Vulnerabilities in third-party software unrelated to Aetheria's implementation.
- Issues requiring physical access to an unlocked device.
- Social engineering attacks.
- Denial-of-service attacks requiring unrealistic resources or conditions.
- Bugs that do not have a demonstrable security impact.
- Vulnerabilities affecting unsupported or modified builds, unless they also affect a supported release.

For vulnerabilities originating in third-party dependencies, please report them to the respective upstream maintainers as well.

## Responsible Disclosure

We ask security researchers to:

- Act in good faith and avoid disrupting services or other users.
- Avoid accessing, modifying, or deleting data belonging to other people.
- Never expose private manuscripts or personal information.
- Give the maintainer a reasonable opportunity to investigate and address the vulnerability before public disclosure.
- Avoid publicly sharing exploit details before a fix or mitigation is available.

Aetheria appreciates the work of security researchers who help make the application safer for everyone.

---

*Last reviewed: December 2026.*
