// Property-type-aware walkthrough profiles and walking-order starter room
// generation for New check-in. Room names remain English because they become
// report text (see AGENTS.md "Languages").

enum WalkthroughProfile {
  condo,
  hdb,
  landed,
  gcb,
  commercial;

  String get propertyType => switch (this) {
    WalkthroughProfile.condo => 'PRIVATE_NON_LANDED',
    WalkthroughProfile.hdb => 'HDB',
    WalkthroughProfile.landed => 'LANDED',
    WalkthroughProfile.gcb => 'LANDED',
    WalkthroughProfile.commercial => 'COMMERCIAL',
  };

  bool get isLanded =>
      this == WalkthroughProfile.landed || this == WalkthroughProfile.gcb;

  bool get hasBedrooms => this != WalkthroughProfile.commercial;

  static WalkthroughProfile fromSuggestion({
    String? propertyType,
    String? subType,
    bool allowHdb = true,
  }) {
    if (subType == 'GCB') return WalkthroughProfile.gcb;
    if (subType == 'LANDED' || propertyType == 'LANDED') {
      return WalkthroughProfile.landed;
    }
    if ((subType == 'HDB' || propertyType == 'HDB') && allowHdb) {
      return WalkthroughProfile.hdb;
    }
    if (subType == 'COMMERCIAL' || propertyType == 'COMMERCIAL') {
      return WalkthroughProfile.commercial;
    }
    return WalkthroughProfile.condo;
  }

  static WalkthroughProfile? fromCode(String? code, {bool allowHdb = true}) {
    for (final profile in WalkthroughProfile.values) {
      if (profile.name == code) {
        if (!allowHdb && profile == WalkthroughProfile.hdb) {
          return WalkthroughProfile.condo;
        }
        return profile;
      }
    }
    return null;
  }
}

const landedLevelOptions = <String>['Basement', 'L1', 'L2', 'L3', 'Attic'];

class WalkthroughRoomDefaults {
  const WalkthroughRoomDefaults({
    required this.bedrooms,
    required this.bathrooms,
    required this.levels,
    required this.spaces,
  });

  final int bedrooms;
  final int bathrooms;
  final Set<String> levels;
  final Map<String, bool> spaces;
}

/// Default room toggles for each walkthrough profile. Condo starts with the
/// same 6 rooms Kivilo has always used (Living room, Kitchen, 2 beds, 2 baths)
/// with the extra condo spaces one tap away.
WalkthroughRoomDefaults defaultsForProfile(
  WalkthroughProfile profile, {
  int? suggestedBedrooms,
  int? suggestedBathrooms,
}) {
  switch (profile) {
    case WalkthroughProfile.condo:
      return WalkthroughRoomDefaults(
        bedrooms: (suggestedBedrooms ?? 2).clamp(0, 5),
        bathrooms: (suggestedBathrooms ?? 2).clamp(1, 4),
        levels: const {},
        spaces: {
          'Living room': true,
          'Dining room': false,
          'Kitchen': true,
          'Balcony': false,
          "Yard / Helper's room": false,
          'Aircon units': false,
          'Keys & access cards': false,
        },
      );
    case WalkthroughProfile.hdb:
      return WalkthroughRoomDefaults(
        bedrooms: (suggestedBedrooms ?? 3).clamp(0, 5),
        bathrooms: (suggestedBathrooms ?? 2).clamp(1, 4),
        levels: const {},
        spaces: {
          'Main door & gate': true,
          'Living & dining': true,
          'Kitchen': true,
          'Service yard': true,
          'Storeroom / bomb shelter': true,
          'Keys & meters': true,
        },
      );
    case WalkthroughProfile.landed:
      return WalkthroughRoomDefaults(
        bedrooms: (suggestedBedrooms ?? 4).clamp(0, 6),
        bathrooms: (suggestedBathrooms ?? 4).clamp(1, 6),
        levels: const {'L1', 'L2'},
        spaces: {
          'Gate & car porch': true,
          'Garden / patio': true,
          'Pool': false,
          'Living room': true,
          'Dining room': true,
          'Dry kitchen': false,
          'Wet kitchen': true,
          'Powder room': false,
          "Helper's room": true,
          'Roof terrace': false,
          'Keys, remotes & meters': true,
        },
      );
    case WalkthroughProfile.gcb:
      return WalkthroughRoomDefaults(
        bedrooms: (suggestedBedrooms ?? 5).clamp(0, 6),
        bathrooms: (suggestedBathrooms ?? 5).clamp(1, 6),
        levels: const {'L1', 'L2', 'Attic'},
        spaces: {
          'Gate & car porch': true,
          'Garden / patio': true,
          'Pool': true,
          'Living room': true,
          'Dining room': true,
          'Dry kitchen': true,
          'Wet kitchen': true,
          'Powder room': true,
          "Helper's room": true,
          'Roof terrace': true,
          'Keys, remotes & meters': true,
        },
      );
    case WalkthroughProfile.commercial:
      return const WalkthroughRoomDefaults(
        bedrooms: 0,
        bathrooms: 0,
        levels: {},
        spaces: {
          'Main area / Reception': true,
          'Meeting room': true,
          'Pantry': true,
          'Washroom': true,
          'Storage': false,
          'Keys & access': true,
        },
      );
  }
}

/// Builds the check-in room list in natural walking order for the chosen
/// profile, followed by any custom rooms added by the agent.
List<String> buildWalkthroughRooms({
  required WalkthroughProfile profile,
  required int bedrooms,
  required int bathrooms,
  required Set<String> levels,
  required Map<String, bool> spaces,
  required List<String> custom,
}) {
  bool on(String name) => spaces[name] == true;

  switch (profile) {
    case WalkthroughProfile.condo:
      return [
        for (final name in ['Living room', 'Dining room', 'Kitchen'])
          if (on(name)) name,
        for (var i = 1; i <= bedrooms; i++)
          bedrooms == 1 ? 'Bedroom' : 'Bedroom $i',
        for (var i = 1; i <= bathrooms; i++)
          bathrooms == 1 ? 'Bathroom' : 'Bathroom $i',
        for (final name in [
          'Balcony',
          "Yard / Helper's room",
          'Aircon units',
          'Keys & access cards',
        ])
          if (on(name)) name,
        ...custom,
      ];

    case WalkthroughProfile.hdb:
      return [
        for (final name in [
          'Main door & gate',
          'Living & dining',
          'Kitchen',
          'Service yard',
          'Storeroom / bomb shelter',
        ])
          if (on(name)) name,
        for (var i = 1; i <= bedrooms; i++)
          if (i == 1) 'Master bedroom' else 'Bedroom $i',
        for (var i = 1; i <= bathrooms; i++)
          if (i == 1)
            bathrooms == 1 ? 'Bathroom' : 'Master bathroom'
          else if (bathrooms == 2)
            'Common bathroom'
          else
            'Bathroom $i',
        if (on('Keys & meters')) 'Keys & meters',
        ...custom,
      ];

    case WalkthroughProfile.landed:
    case WalkthroughProfile.gcb:
      return _buildLandedRooms(
        bedrooms: bedrooms,
        bathrooms: bathrooms,
        levels: levels,
        on: on,
        custom: custom,
      );

    case WalkthroughProfile.commercial:
      return [
        for (final name in [
          'Main area / Reception',
          'Meeting room',
          'Pantry',
          'Washroom',
          'Storage',
          'Keys & access',
        ])
          if (on(name)) name,
        ...custom,
      ];
  }
}

List<String> _buildLandedRooms({
  required int bedrooms,
  required int bathrooms,
  required Set<String> levels,
  required bool Function(String) on,
  required List<String> custom,
}) {
  final hasLevels = levels.isNotEmpty;
  final hasBasement = levels.contains('Basement');
  final hasL1 = levels.contains('L1');
  final hasL2 = levels.contains('L2');
  final hasL3 = levels.contains('L3');
  final hasAttic = levels.contains('Attic');

  String withLevel(String level, String room) =>
      hasLevels ? '$level · $room' : room;

  final mainFloor = hasL1
      ? 'L1'
      : hasL2
      ? 'L2'
      : hasBasement
      ? 'Basement'
      : hasL3
      ? 'L3'
      : 'Attic';

  final primaryBedFloor = hasL2
      ? 'L2'
      : hasL1
      ? 'L1'
      : hasL3
      ? 'L3'
      : hasAttic
      ? 'Attic'
      : 'Basement';

  final upperBedFloor = hasL3
      ? 'L3'
      : hasAttic
      ? 'Attic'
      : primaryBedFloor;

  final rooms = <String>[];

  // Outside spaces first, matching how an agent walks in from the gate.
  for (final name in ['Gate & car porch', 'Garden / patio', 'Pool']) {
    if (on(name)) rooms.add('Outside · $name');
  }

  // Basement spaces if selected.
  if (hasBasement) {
    if (on("Helper's room")) {
      rooms.add('Basement · Helper\'s room');
    } else {
      rooms.add('Basement · Common area');
    }
  }

  // Main living floor (typically L1).
  for (final name in [
    'Living room',
    'Dining room',
    'Dry kitchen',
    'Wet kitchen',
    'Powder room',
  ]) {
    if (on(name)) rooms.add(withLevel(mainFloor, name));
  }
  if (!hasBasement && on("Helper's room")) {
    rooms.add(withLevel(mainFloor, "Helper's room"));
  }

  // Bedrooms and bathrooms across upper levels in walking order.
  final primaryBeds = <String>[];
  final upperBeds = <String>[];
  for (var i = 1; i <= bedrooms; i++) {
    final label = i == 1 ? 'Master bedroom' : 'Bedroom $i';
    if (upperBedFloor != primaryBedFloor && i > 3) {
      upperBeds.add(withLevel(upperBedFloor, label));
    } else {
      primaryBeds.add(withLevel(primaryBedFloor, label));
    }
  }

  final primaryBaths = <String>[];
  final upperBaths = <String>[];
  for (var i = 1; i <= bathrooms; i++) {
    final label = i == 1
        ? (bathrooms == 1 ? 'Bathroom' : 'Master bathroom')
        : 'Bathroom $i';
    if (upperBedFloor != primaryBedFloor && i > 3) {
      upperBaths.add(withLevel(upperBedFloor, label));
    } else {
      primaryBaths.add(withLevel(primaryBedFloor, label));
    }
  }

  rooms
    ..addAll(primaryBeds)
    ..addAll(primaryBaths)
    ..addAll(upperBeds)
    ..addAll(upperBaths);

  // Attic / roof terrace.
  if (on('Roof terrace')) {
    rooms.add(hasAttic ? 'Attic · Roof terrace' : 'Roof terrace');
  }

  // Handover closeout.
  if (on('Keys, remotes & meters')) {
    rooms.add('Keys, remotes & meters');
  }

  rooms.addAll(custom);
  return rooms;
}
