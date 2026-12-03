'use strict';

const { seed } = require('../scripts/lib/december2026Pricing');

module.exports = {
  async up(queryInterface) {
    console.log('December 2026 pricing', await seed(queryInterface));
  },
  async down() {
    throw new Error('Reversing this import requires the pre-seed product backup.');
  },
};
