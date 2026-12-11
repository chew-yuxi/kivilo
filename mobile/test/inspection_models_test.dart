import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/models/agency.dart';
import 'package:kivilo/models/inspection.dart';
import 'package:kivilo/models/listing.dart';
import 'package:kivilo/models/report.dart';

void main() {
  test('detail carries native lifecycle, comparison and publication state', () {
    final detail = InspectionDetail.fromJson({
      'id': 'inspection-1',
      'tenancyRecordId': 'tenancy-1',
      'kind': 'CHECK_OUT',
      'status': 'AWAITING_SIGNATURE',
      'property': '2 Marina Boulevard',
      'landlord': 'Landlord',
      'landlordId': 'landlord-1',
      'tenant': 'Tenant',
      'tenantId': 'tenant-1',
      'summary': 'Kitchen chip noted',
      'baselineId': 'check-in-1',
      'checkOutId': null,
      'shareToken': null,
      'shareUrl': null,
      'latestAssessment': {'version': 2, 'publishedAt': '2026-10-10T09:00:00Z'},
      'assessmentDraftChanged': true,
      'checkOutItems': [
        {'id': 'item-out', 'label': 'Kitchen · Counter'},
      ],
      'checkInItems': [
        {'id': 'item-in', 'label': 'Kitchen · Counter'},
      ],
      'signatures': [
        {'stakeholderId': 'landlord-1', 'signedAt': '2026-10-10T08:30:00Z'},
      ],
      'findings': [
        {
          'id': 'finding-1',
          'changeType': 'DAMAGE',
          'verdict': 'UNDECIDED',
          'rationale': 'Chip at counter edge',
          'estimatedCost': null,
          'itemLabel': 'Kitchen · Counter',
          'baselineLabel': 'Kitchen · Counter',
          'editedByHuman': false,
        },
      ],
      'rooms': [
        {
          'id': 'room-1',
          'name': 'Kitchen',
          'status': 'REVIEWED',
          'items': 1,
          'photos': 2,
          'videos': 1,
        },
      ],
    });

    expect(detail.clientChecksEnabled, isFalse);
    expect(detail.isOpen, isFalse);
    expect(detail.allRoomsReviewed, isTrue);
    expect(detail.signedBy('landlord-1'), isTrue);
    expect(detail.signedBy('tenant-1'), isFalse);
    expect(detail.latestAssessment!.version, 2);
    expect(detail.assessmentDraftChanged, isTrue);
    expect(detail.findings.single.verdict, 'UNDECIDED');
    expect(detail.checkOutItems.single.id, 'item-out');
    expect(detail.checkInItems.single.label, 'Kitchen · Counter');
  });

  test('room review carries its items and original photo marks', () {
    final room = RoomDetail.fromJson({
      'room': {
        'id': 'room-1',
        'name': 'Kitchen',
        'status': 'REVIEW',
      },
      'position': {'index': 1, 'total': 1},
      'next': null,
      'items': [
        {
          'id': 'item-1',
          'name': 'Counter',
          'category': 'FIXTURE',
          'condition': 'FAIR',
          'quantity': 1,
          'notes': null,
          'identifier': null,
          'meterReading': null,
        },
      ],
      'captures': [
        {
          'id': 'capture-1',
          'kind': 'PHOTO',
          'url': 'https://example.test/signed',
          'note': 'Counter edge',
          'annotations': {'v': 1, 'marks': []},
        },
      ],
    });

    expect(room.items.single.condition, 'FAIR');
    expect(room.items.single.baselineKey, isNull);
    expect(room.captures.single.posterUrl, isNull);
    expect(room.captures.single.annotations!['v'], 1);
    // A check-in room, or a server older than the field.
    expect(room.checkIn, isNull);
  });

  test('a check-out room carries the room as it was at check-in', () {
    final room = RoomDetail.fromJson({
      'room': {'id': 'room-out', 'name': 'Kitchen', 'status': 'REVIEW'},
      'position': {'index': 1, 'total': 1},
      'next': null,
      'items': [
        {
          'id': 'item-out',
          'name': 'Hob',
          'category': 'APPLIANCE',
          'condition': 'DAMAGED',
          'quantity': 1,
          'notes': 'Cracked glass',
          'identifier': null,
          'meterReading': null,
          'baselineKey': 'item:item-in',
        },
        {
          'id': 'item-new',
          'name': 'Toaster',
          'category': 'APPLIANCE',
          'condition': 'GOOD',
          'quantity': 1,
          'notes': null,
          'identifier': null,
          'meterReading': null,
          'baselineKey': null,
        },
      ],
      'captures': [],
      'checkIn': {
        'baselineId': 'check-in-1',
        'conductedAt': '2024-01-02T03:00:00.000Z',
        'lines': [
          {
            'key': 'item:item-in',
            'name': 'Hob',
            'condition': 'GOOD',
            'quantity': 2,
            'notes': 'Light scratches',
            'identifier': 'HOB-42',
            'meterReading': null,
            'update': false,
          },
        ],
        'photos': [
          {
            'id': 'capture-in',
            'url': 'https://example.test/check-in',
            'caption': 'Fridge rating plate',
            'update': false,
            'annotations': null,
          },
        ],
      },
    });

    final checkIn = room.checkIn!;
    expect(checkIn.baselineId, 'check-in-1');
    expect(checkIn.photos.single.url, 'https://example.test/check-in');
    expect(checkIn.lines.single.key, room.items.first.baselineKey);
    expect(checkIn.lines.single.identifier, 'HOB-42');
    expect(room.items.last.baselineKey, isNull);
  });

  test('a video capture carries its server-made poster when there is one', () {
    final video = EvidenceCapture.fromJson({
      'id': 'capture-2',
      'kind': 'VIDEO',
      'url': 'https://example.test/video',
      'posterUrl': 'https://example.test/poster',
    });
    expect(video.posterUrl, 'https://example.test/poster');
  });

  test(
    'a photo carries its small copy for tiles, and none from an older server',
    () {
      final photo = CheckInPhoto.fromJson({
        'id': 'photo-1',
        'url': 'https://example.test/original',
        'posterUrl': 'https://example.test/poster',
        'update': false,
      });
      expect(photo.posterUrl, 'https://example.test/poster');
      final older = CheckInPhoto.fromJson({
        'id': 'photo-1',
        'url': 'https://example.test/original',
        'update': false,
      });
      expect(older.posterUrl, isNull);
    },
  );

  test(
    'null-safe fallbacks handle cached or partial inspection, agency, report and staging JSON',
    () {
      expect(ComparableItem.listFromJson(null), isEmpty);

      final detail = InspectionDetail.fromJson({
        'id': 'insp-old',
        'tenancyRecordId': 'ten-1',
        'kind': 'CHECK_OUT',
        'status': 'REVIEW',
        'property': '10 Anson Rd',
        'landlord': 'Landlord',
        'landlordId': 'll-1',
        'tenant': 'Tenant',
        'tenantId': 'tn-1',
        'summary': null,
        'baselineId': null,
        'checkOutId': null,
        'shareToken': null,
        'shareUrl': null,
        'rooms': const <dynamic>[],
        'signatures': const <dynamic>[],
        'findings': const <dynamic>[],
      });
      expect(detail.assessmentDraftChanged, isFalse);
      expect(detail.checkOutItems, isEmpty);
      expect(detail.checkInItems, isEmpty);

      final agencyNullBranding = AgencyDetail.fromJson({
        'id': 'ag-1',
        'name': 'Harbour Homes',
        'role': 'OWNER',
        'canManage': true,
        'members': const <dynamic>[],
        'tenancies': const <dynamic>[],
        'activity': const <dynamic>[],
        'branding': null,
      });
      expect(agencyNullBranding.branding.agencyName, 'Harbour Homes');

      final findingNoEvidence = ReportFinding.fromJson({
        'id': 'f-1',
        'itemLabel': 'Living room, Wall',
        'verdict': 'FAIR_WEAR',
        'rationale': 'Light scuff mark.',
        'evidence': null,
      });
      expect(findingNoEvidence.evidenceImages, isEmpty);

      final proUsageFallback = StagingUsage.fromJson({
        'used': 5,
        'remaining': 0,
        'plan': 'PRO',
        'needsMoreSeats': true,
        'topupRemaining': 4,
      });
      expect(proUsageFallback.limit, 100);
      expect(proUsageFallback.needsMoreSeats, isTrue);
      expect(proUsageFallback.topupRemaining, 4);

      final roomWithLateCapture = RoomDetail.fromJson({
        'room': {'id': 'r-1', 'name': 'Kitchen', 'status': 'REVIEWED'},
        'items': const <dynamic>[],
        'captures': const <dynamic>[],
        'hasUnstampedCaptures': true,
      });
      expect(roomWithLateCapture.hasUnstampedCaptures, isTrue);
    },
  );

  test('a reviewed room with a later photo is not counted as reviewed', () {
    RoomSummary summary(Map<String, dynamic> extra) => RoomSummary.fromJson({
      'id': 'r-1',
      'name': 'Kitchen',
      'status': 'REVIEWED',
      'items': 2,
      'photos': 3,
      'videos': 0,
      ...extra,
    });

    final late = summary({'hasUnstampedCaptures': true});
    expect(late.needsReviewAgain, isTrue);
    expect(late.reviewed, isFalse);

    // An older server sends no field; the room reads as it always did.
    final older = summary({});
    expect(older.hasUnstampedCaptures, isFalse);
    expect(older.reviewed, isTrue);

    final waiting = RoomSummary.fromJson({
      'id': 'r-2',
      'name': 'Bedroom',
      'status': 'REVIEW',
      'items': 1,
      'photos': 1,
      'videos': 0,
      'hasUnstampedCaptures': true,
    });
    expect(waiting.needsReviewAgain, isFalse);
    expect(waiting.reviewed, isFalse);
  });
}
