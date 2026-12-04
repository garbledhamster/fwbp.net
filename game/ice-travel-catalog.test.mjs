import test from 'node:test';
import assert from 'node:assert/strict';
import lake from './lake-map-data.mjs';
import { routeFor, travelOptions, travelVehicles, vehicleById } from './ice-travel-catalog.mjs';

test('a new profile walks and Snowdog is the first powered purchase', () => {
  assert.deepEqual(travelOptions({}).map(vehicle => vehicle.id), ['walk']);
  assert.equal(travelVehicles[1].id, 'snowdog');
  assert.deepEqual(travelOptions({ travel: { owned: ['truck', 'invalid', 'snowdog'] } }).map(vehicle => vehicle.id),
    ['walk', 'snowdog', 'truck']);
});

test('the same ramp route gives 60 seconds walking and 10 in the truck at its farthest spot', () => {
  const routes = lake.cells.map(cell => ({ cell, route: routeFor(cell, 'walk') }));
  const farthest = routes.reduce((longest, next) => next.route.distance > longest.route.distance ? next : longest);
  const closest = routes.reduce((nearest, next) => next.route.distance < nearest.route.distance ? next : nearest);
  assert.equal(farthest.route.durationMs, 60_000);
  assert.equal(routeFor(farthest.cell, 'truck').durationMs, 10_000);
  assert.ok(closest.route.durationMs < farthest.route.durationMs);
  assert.ok(routeFor(farthest.cell, 'snowdog').durationMs > routeFor(farthest.cell, 'truck').durationMs);
  assert.ok(routeFor(farthest.cell, 'snowdog').durationMs < farthest.route.durationMs);
  assert.equal(farthest.route.maxCoins, 0);
  assert.ok(routeFor(farthest.cell, 'truck').maxCoins > routeFor(closest.cell, 'truck').maxCoins);
});

test('each powered ride has a distinct price, speed and handling', () => {
  const rides = travelVehicles.slice(1);
  assert.equal(rides.length, 5);
  assert.equal(new Set(rides.map(ride => ride.label)).size, rides.length);
  assert.equal(new Set(rides.map(ride => ride.cost)).size, rides.length);
  assert.equal(new Set(rides.map(ride => ride.fullMs)).size, rides.length);
  assert.equal(new Set(rides.map(ride => ride.turnMs)).size, rides.length);
  assert.equal(vehicleById('not-a-ride'), undefined);
  assert.equal(routeFor(lake.cells[0], 'not-a-ride'), null);
});

test('different fishing spots approach painted Mille Lacs shores from different bearings', () => {
  const views = lake.cells.map(cell => routeFor(cell, 'walk'));
  assert.equal(new Set(views.map(route => route.bearing)).size, lake.cells.length);
  assert.equal(new Set(views.map(route => route.backdrop)).size, 3);
  assert.ok(views.every(route => Math.abs(route.viewOffset) < 1));
});

test('walking from a neighboring hole gives the shorter route without changing the gait speed', () => {
  const rampTrip = routeFor({ x: 373, y: 287 }, 'walk');
  const shortTrip = routeFor({ x: 373, y: 287 }, 'walk', { x: 243, y: 287 });
  assert.ok(shortTrip.durationMs < rampTrip.durationMs);
  assert.equal(shortTrip.distance, 130);
  assert.ok(Math.abs(shortTrip.courseDistance / shortTrip.durationMs -
    rampTrip.courseDistance / rampTrip.durationMs) < 1e-10);
});
