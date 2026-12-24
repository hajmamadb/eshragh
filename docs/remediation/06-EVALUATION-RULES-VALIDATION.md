# Evaluation Rules Validation

**Status:** Policy validation plan; no threshold or formula was changed.

## Reported scoring rule

`BUG-20261212-006-077A` reports a 0–100 score, four bands, and weighted criteria:

| Band | Reported range |
|---|---:|
| Weak | 0–40 |
| Medium | 41–60 |
| Good | 61–80 |
| Excellent | 81–100 |

| Criterion | Reported maximum weight |
|---|---:|
| Message/content | 25 |
| Medium-specific requirements | 15 |
| Quality/skill | 30 |
| Impact and message-transfer strength | 30 |
| **Total** | **100** |

The report also expects a conversion from a weighted calculation to hours/days but does not define the formula, units, rounding, input ranges, or treatment of missing values.

## Existing-code distinction

The repository contains a tested scoring engine with band boundaries at 40/41, 60/61, and 80/81. Other evaluation code uses thresholds A >= 85, B >= 70, and C >= 50. These may represent different products or evaluation models. Do not unify them based only on the similar vocabulary.

The existing evaluation test passes, but that result does not prove that the reported role-specific policy or hour/day conversion is implemented.

## Required policy decisions

- Canonical model name and owner; identify all callers and persisted result fields.
- Whether the four weights are fixed across roles or only apply to selected roles.
- Allowed score for each criterion and whether weights are maxima, multipliers, or normalization factors.
- Exact formula from component scores to 0–100 and from score to time units.
- Handling of blank, zero, invalid, decimal, duplicated, or incomplete inputs.
- Rounding method and whether intermediate or final values are rounded.
- Versioning and whether historical outcomes retain the formula version used.
- Whether band thresholds are inclusive as written and how role-specific rules differ.

## Required test vectors

The policy owner must supply signed expected outputs for:

- Minimum, maximum, zero, and missing values.
- Just below/at/above every boundary: 39/40/41, 59/60/61, 79/80/81.
- Each criterion at zero and at its maximum.
- Mixed values whose weighted total is known.
- Decimal input and rounding.
- Invalid values and incomplete records.
- Same input evaluated under two rule versions.
- Time conversion at low, middle, and high score with expected hours/days.

Tests must encode owner-approved expected values, not reverse-engineered guesses. Keep the existing engines separate until the model owners approve a mapping.
