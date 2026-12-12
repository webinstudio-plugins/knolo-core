# Prepare a split manifest

Keep one row per example. Record a unique id, its assigned split, a group
id for the original capture, and the lowercase SHA-256 of the original
input bytes. Compute the digest before adding labels or file paths. Renaming
an input should leave its digest unchanged.

Give a crop and its original the same group id. Namespace ids by collection
when different collections reuse numbers. Reject missing ids or hashes.
Treating all unknown origins as one group invents links between records.
Giving every unknown origin a new id hides links.
