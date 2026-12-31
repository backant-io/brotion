#!/usr/bin/env python3
"""Our changes in the server of AFFiNE Community Edition (AGPL-3.0). python3 patch.py AFFINE_FOLDER

Each edit must find its text one time. If AFFiNE changes the place, the build stops.
"""
import pathlib, sys

AF = pathlib.Path(sys.argv[1])


def edit(path, old, new):
    p = AF / path
    s = p.read_text()
    if s.count(old) != 1:
        sys.exit(f'STOP: {path} has changed in AFFiNE. Not found one time:\n{old}')
    p.write_text(s.replace(old, new))


# The limits of the free edition are in a file that is compiled in. The file has a signature, and the key to check it
# is only on the build computers of AFFiNE: a server that is built from the same source has 0 seats and 0 bytes.
# An own build reads the same file without this check. The limits do not change: 10 seats, 100 GB, 100 MB for a file.
# Licenses that AFFiNE sells are checked as before.
edit('packages/backend/native/src/license_v2.rs',
     '''    .unwrap_or(DateTime::UNIX_EPOCH);
  match verify_license_v2_with_keys(payload, community_public_key, None, None, baseline_time) {''',
     '''    .unwrap_or(DateTime::UNIX_EPOCH);
  if community_public_key.is_none()
    && let Ok(LicenseEnvelopeV2 { claims, .. }) = serde_json::from_slice::<LicenseEnvelopeV2>(payload)
    && claims.kid == COMMUNITY_DEFAULT_KID
    && claims.tier == "selfhost_default"
    && !claims.rights.commercial
    && !claims.rights.unlimited_copilot
  {
    return VerifiedLicenseV2 { claims, issued_at: baseline_time, not_before: baseline_time, expires_at: None }.to_access_grant();
  }
  match verify_license_v2_with_keys(payload, community_public_key, None, None, baseline_time) {''')

# The server asks affine.pro for a new version. Our versions come from us
edit('packages/backend/server/src/core/config/resolver.ts',
     '''    if (!this.selfhosted) {
      return null;
    }

    const channel''',
     '''    if (this.selfhosted) {
      return null;
    }

    const channel''')
