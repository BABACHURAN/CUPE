# Experimental smart crop

Gradient-oriented line voting on a maximum 400px preview, spatially distributed candidate selection, convexity/area/edge-contrast checks and explicit left/right notebook gutter scoring. Original brightness detector is the fallback for single-sheet mode. Confirmation remains mandatory via Apply crop & scan.

Local Node 22.16.0 algorithm checks: synthetic perspective sheet max corner deviation 3.45px (300x400); synthetic right page 1.97px (300x400); negative low-contrast fixture rejected; user notebook preview 15.56px deviation against approximate manually selected corners (602x800 preview). The notebook automatic single-sheet and left-page modes returned no candidate. Right-page mode found a candidate; the gutter is scored as a ridge, not a brightness step. User photo not published. No broad holdout, Android timing, end-to-end browser test or proprietary Adobe comparison. These four checks are not evidence of universal crop accuracy. Scanner filters unchanged.

Update 13 Dec 2026 (gradient-lines-v2): illumination normalisation before
voting (grayscale divided by large-kernel blurred copy, radius
clamp(min(W,H)/30,6,16) at preview scale) plus rejection diagnostics
(considered/rejectedGeometry/rejectedEdge/bestRejected) in every result.
Synthetic notebook fixtures now in smart-crop.test.js (5 tests): symmetric,
left-darker and left-much-darker spreads keep the seam at the gutter;
uniform image returns manual with diagnostics. On the user's left-page
phone photo (1200x1600 copy, not published) auto top corners moved from
298,52 / 961,52 (wrong, included background sheet) to 205,264 / 1023,199
(close to the true page top); left mode top improved but still includes
bright cloth at the left. Still no broad holdout or universal accuracy
claim; manual confirmation remains mandatory.
