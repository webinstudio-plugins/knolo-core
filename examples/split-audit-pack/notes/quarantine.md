# Component quarantine for a split audit

Link records that share a capture group or an exact input digest. Follow
both kinds of link until no new records join the set. If members have
different split labels, hold the entire connected set for review.

Suppose A and B are crops from one capture in training. B has the same
bytes as C in the test set. C and D come from a second capture. Hold A,
B, C and D together. Removing just B and C leaves the two captures on
opposite sides of the split with their shared origin unresolved.
