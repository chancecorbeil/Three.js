// Where the branch runs. The sculpting script and the page both use it, so the
// feet grip exactly what is drawn.

export const BRANCH = { from: -4.6, to: 4.2 };

export const branchY = (x) => -0.02 + 0.055 * x + 0.03 * Math.sin(1.7 * x + 0.5);
export const branchZ = (x) => 0.04 * Math.sin(1.3 * x + 1);
export const branchRadius = (x) => 0.118 + 0.01 * Math.sin(3.1 * x) + 0.006 * Math.sin(7.3 * x + 1) - 0.008 * x;
