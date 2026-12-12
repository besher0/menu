// PERF-TEST-001 applies to products in ONE restaurant, including existing fixture rows.
const catalogSizes = Object.freeze([50, 100, 200, 500]);

function remainingProducts(target, existing) {
  if (!catalogSizes.includes(target) || !Number.isSafeInteger(existing) || existing < 0 || existing > target) {
    throw new RangeError(`PERF-TEST-001: invalid target ${target} for ${existing} existing products`);
  }
  return target - existing;
}

module.exports = { catalogSizes, remainingProducts };
