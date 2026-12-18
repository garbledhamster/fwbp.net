// The walk chooses from the same cast that supplies canvas art and portraits.
const visitors = [
  { id: 'rival', portrait: 'visiting-angler' },
  { id: 'headset', portrait: 'visiting-headset', rodTips: [[3, 121], [4, 83], [5, 68], [5, 68]] },
  { id: 'grant', name: 'Grant', portrait: 'visiting-grant', rodTips: [[27, 142], [28, 124], [31, 106], [26, 136]] },
  { id: 'yendor', name: 'Yendor', portrait: 'visiting-yendor', rodTips: [[8, 149], [9, 134], [11, 111], [9, 139]] },
];

export const visitingAnglers = visitors.map(visitor => visitor.id);

export function visitingAngler(id) {
  return visitors.find(visitor => visitor.id === id) ?? visitors[0];
}

export function chooseVisitingAngler(roll) {
  return visitingAnglers[Math.floor(roll * visitingAnglers.length)] ?? visitingAnglers[0];
}
