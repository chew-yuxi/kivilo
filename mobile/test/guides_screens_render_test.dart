import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:crypto/crypto.dart';
import 'package:dio/dio.dart';
import 'package:drift/drift.dart' show Value;
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:image_picker/image_picker.dart';
import 'package:kivilo/models/agency.dart';
import 'package:kivilo/models/cdd.dart';
import 'package:kivilo/models/floor_plan.dart';
import 'package:kivilo/models/home_tasks.dart';
import 'package:kivilo/models/inspection.dart';
import 'package:kivilo/models/listing.dart';
import 'package:kivilo/models/maintenance.dart';
import 'package:kivilo/models/property_history.dart';
import 'package:kivilo/models/property_work.dart';
import 'package:kivilo/models/renewal.dart';
import 'package:kivilo/models/support.dart';
import 'package:kivilo/models/supporting_documents.dart';
import 'package:kivilo/screens/capture_screen.dart';
import 'package:kivilo/screens/cdd_screen.dart';
import 'package:kivilo/screens/guides_screen.dart';
import 'package:kivilo/screens/home_screen.dart';
import 'package:kivilo/screens/inspection_screen.dart';
import 'package:kivilo/screens/maintenance_hub_screen.dart';
import 'package:kivilo/screens/profile_branding_screen.dart';
import 'package:kivilo/screens/property_history_screen.dart';
import 'package:kivilo/screens/renewal_screen.dart';
import 'package:kivilo/screens/room_screen.dart';
import 'package:kivilo/screens/settings_screen.dart';
import 'package:kivilo/screens/sign_in_screen.dart';
import 'package:kivilo/screens/studio_screen.dart';
import 'package:kivilo/screens/support_chat_screen.dart';
import 'package:kivilo/screens/supporting_documents_screen.dart';
import 'package:kivilo/screens/tenancy_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/capture_queue.dart';
import 'package:kivilo/services/lidar_scanner.dart';
import 'package:kivilo/services/photo_cache.dart';
import 'package:kivilo/services/read_cache.dart';
import 'package:kivilo/services/secure_session_store.dart';
import 'package:kivilo/services/supporting_document_photos.dart';
import 'package:kivilo/ui/kivilo_theme.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

const _proofStage = String.fromEnvironment('RENDER_PROOF');
const _renderGuides = String.fromEnvironment('RENDER_GUIDES');

class _MemoryStorage extends GotrueAsyncStorage {
  final _items = <String, String>{};
  @override
  Future<String?> getItem({required String key}) async => _items[key];
  @override
  Future<void> setItem({required String key, required String value}) async =>
      _items[key] = value;
  @override
  Future<void> removeItem({required String key}) async => _items.remove(key);
}

ThemeData _withRoboto(ThemeData base) => base.copyWith(
  textTheme: base.textTheme.apply(fontFamily: 'Roboto'),
  primaryTextTheme: base.primaryTextTheme.apply(fontFamily: 'Roboto'),
  appBarTheme: base.appBarTheme.copyWith(
    titleTextStyle: base.appBarTheme.titleTextStyle?.copyWith(
      fontFamily: 'Roboto',
    ),
  ),
  listTileTheme: base.listTileTheme.copyWith(
    titleTextStyle: base.listTileTheme.titleTextStyle?.copyWith(
      fontFamily: 'Roboto',
    ),
    subtitleTextStyle: base.listTileTheme.subtitleTextStyle?.copyWith(
      fontFamily: 'Roboto',
    ),
  ),
  chipTheme: base.chipTheme.copyWith(
    labelStyle: (base.chipTheme.labelStyle ?? const TextStyle()).copyWith(
      fontFamily: 'Roboto',
    ),
  ),
  filledButtonTheme: FilledButtonThemeData(
    style: base.filledButtonTheme.style?.copyWith(
      textStyle: WidgetStatePropertyAll(
        (base.filledButtonTheme.style?.textStyle?.resolve({}) ??
                const TextStyle())
            .copyWith(fontFamily: 'Roboto'),
      ),
    ),
  ),
  outlinedButtonTheme: OutlinedButtonThemeData(
    style: base.outlinedButtonTheme.style?.copyWith(
      textStyle: WidgetStatePropertyAll(
        (base.outlinedButtonTheme.style?.textStyle?.resolve({}) ??
                const TextStyle())
            .copyWith(fontFamily: 'Roboto'),
      ),
    ),
  ),
  textButtonTheme: TextButtonThemeData(
    style: base.textButtonTheme.style?.copyWith(
      textStyle: WidgetStatePropertyAll(
        (base.textButtonTheme.style?.textStyle?.resolve({}) ??
                const TextStyle())
            .copyWith(fontFamily: 'Roboto'),
      ),
    ),
  ),
);

Future<void> _loadFonts() async {
  final fontDir = Directory(
    '/Users/liguro/flutter/bin/cache/artifacts/material_fonts',
  );
  if (!fontDir.existsSync()) return;

  for (final family in [
    'Roboto',
    'Ahem',
    'FlutterTest',
    'CupertinoSystemText',
    'CupertinoSystemDisplay',
    '.SF Pro Text',
    '.SF Pro Display',
  ]) {
    final roboto = FontLoader(family);
    for (final name in [
      'Roboto-Regular.ttf',
      'Roboto-Medium.ttf',
      'Roboto-Bold.ttf',
      'Roboto-Light.ttf',
    ]) {
      final file = File('${fontDir.path}/$name');
      if (file.existsSync()) {
        final bytes = await file.readAsBytes();
        roboto.addFont(Future.value(ByteData.sublistView(bytes)));
      }
    }
    await roboto.load();
  }

  final iconsFile = File('${fontDir.path}/MaterialIcons-Regular.otf');
  if (iconsFile.existsSync()) {
    final icons = FontLoader('MaterialIcons');
    final bytes = await iconsFile.readAsBytes();
    icons.addFont(Future.value(ByteData.sublistView(bytes)));
    await icons.load();
  }
}

Uint8List _renderFloorPlanPng() {
  final canvas = img.Image(width: 640, height: 460);
  img.fill(canvas, color: img.ColorRgb8(250, 251, 252));
  for (var x = 40; x < 640; x += 40) {
    img.drawLine(
      canvas,
      x1: x,
      y1: 0,
      x2: x,
      y2: 460,
      color: img.ColorRgb8(236, 240, 244),
    );
  }
  for (var y = 40; y < 460; y += 40) {
    img.drawLine(
      canvas,
      x1: 0,
      y1: y,
      x2: 640,
      y2: y,
      color: img.ColorRgb8(236, 240, 244),
    );
  }
  final wall = img.ColorRgb8(31, 41, 55);
  final roomFill = img.ColorRgb8(255, 255, 255);
  img.fillRect(canvas, x1: 36, y1: 36, x2: 604, y2: 424, color: roomFill);
  img.drawRect(
    canvas,
    x1: 36,
    y1: 36,
    x2: 604,
    y2: 424,
    color: wall,
    thickness: 5,
  );
  img.drawLine(canvas, x1: 340, y1: 36, x2: 340, y2: 260, color: wall, thickness: 4);
  img.drawLine(canvas, x1: 36, y1: 260, x2: 604, y2: 260, color: wall, thickness: 4);
  img.drawLine(canvas, x1: 300, y1: 260, x2: 300, y2: 424, color: wall, thickness: 4);
  final door = img.ColorRgb8(190, 24, 93);
  img.drawLine(canvas, x1: 340, y1: 185, x2: 340, y2: 235, color: door, thickness: 5);
  img.drawLine(canvas, x1: 150, y1: 260, x2: 210, y2: 260, color: door, thickness: 5);
  img.drawLine(canvas, x1: 420, y1: 260, x2: 470, y2: 260, color: door, thickness: 5);
  return Uint8List.fromList(img.encodePng(canvas));
}

class _RenderLidar extends LidarScanner {
  const _RenderLidar();
  @override
  Future<bool> isSupported() async => true;
}

class _RenderSupportingPhotos extends SupportingDocumentPhotos {
  _RenderSupportingPhotos(Api api) : super(api: api, tenancyId: 'tenancy-1');
  @override
  Future<void> recover() async {}
  @override
  Future<Map<String, List<PendingCapture>>> pending(
    Iterable<String> ids,
  ) async => {};
  @override
  Future<bool?> add(String requestId, ImageSource source) async => true;
}

class _RenderApi extends Api {
  _RenderApi({this.roomDetail, this.includeRenewal = false})
    : super(
        attachAuth: false,
        cache: ReadCache(),
        dio: Dio(BaseOptions(baseUrl: 'https://kivilo.test')),
      );

  final RoomDetail? roomDetail;
  final bool includeRenewal;

  static final _planBytes = _renderFloorPlanPng();

  static List<PropertyFloorPlan> get _samplePlans => [
    PropertyFloorPlan(
      id: 'fp-1',
      label: 'Level 1',
      sortOrder: 0,
      mimeType: 'image/png',
      width: 640,
      height: 460,
      areaSqm: 112,
      url: 'https://kivilo.test/floor-plan-1.png',
      createdAt: '2026-12-01T00:00:00Z',
      memoryBytes: _planBytes,
      pins: const [
        FloorPlanPin(
          id: 'pin-1',
          x: 0.28,
          y: 0.30,
          label: 'Living room',
          roomKey: 'living room',
        ),
        FloorPlanPin(
          id: 'pin-2',
          x: 0.74,
          y: 0.30,
          label: 'Master bedroom',
          roomKey: 'master bedroom',
        ),
        FloorPlanPin(
          id: 'pin-3',
          x: 0.26,
          y: 0.76,
          label: 'Kitchen',
          roomKey: 'kitchen',
        ),
      ],
    ),
  ];

  @override
  Future<UserProfile> me() async => const UserProfile(
    id: 'yuxi',
    name: 'Yuxi Lin',
    roles: ['AGENT'],
    country: 'SG',
    phone: '+65 9123 4567',
    email: 'yuxi@kivilo.app',
    contexts: UserContexts(work: true, landlord: false, tenant: false),
  );

  @override
  Future<AgencyIndex> agencies() async => const AgencyIndex(
    agencies: [
      AgencySummary(
        id: 'agency-1',
        name: 'PropNex Team',
        role: 'OWNER',
        memberCount: 4,
      ),
    ],
    invitations: [],
  );

  @override
  Future<AgencyDetail> agency(String id) async => const AgencyDetail(
    id: 'agency-1',
    name: 'PropNex Team',
    role: 'OWNER',
    canManage: true,
    members: [],
    tenancies: [],
    activity: [],
  );

  @override
  Future<String?> workspacePreference() async => 'all';

  @override
  Future<void> saveWorkspacePreference(String? value) async {}

  @override
  Future<AgentBranding?> branding() async => const AgentBranding(
    agencyName: 'Kivilo Partners',
    ceaRegistration: 'R064218G',
    agencyLicence: 'L3009250K',
    phone: '+65 9123 4567',
  );

  @override
  Future<WorkspacePlan> plan() async =>
      const WorkspacePlan(pro: true, activeProperties: 6, limit: 25, seats: 4);

  @override
  Future<Map<String, dynamic>> deletionRequest() async => {'request': null};

  @override
  Future<SupportOverview> supportOverview() async => SupportOverview(
    assistantEnabled: true,
    assistantName: 'Kivilo AI',
    activeCase: SupportCaseDetail(
      id: 'case-1',
      subject: 'Virtual staging question',
      status: 'OPEN',
      handedOff: true,
      createdAt: DateTime(2026, 12, 4),
      updatedAt: DateTime(2026, 12, 4),
      messages: [
        SupportChatMessage(
          id: 'm1',
          author: 'CUSTOMER',
          body: 'Does virtual staging keep the room dimensions identical?',
          createdAt: DateTime(2026, 12, 4, 10, 0),
        ),
        SupportChatMessage(
          id: 'm2',
          author: 'ASSISTANT',
          body:
              'Yes! Kivilo locks existing walls, windows, aircon units and floor tiles so staged listings reflect real proportions.',
          createdAt: DateTime(2026, 12, 4, 10, 1),
        ),
        SupportChatMessage(
          id: 'm3',
          author: 'STAFF',
          body:
              'Hi Yuxi, I checked your billing record and emailed a fresh PDF copy.',
          createdAt: DateTime(2026, 12, 4, 10, 4),
        ),
      ],
    ),
    cases: const [],
  );

  @override
  Future<HomeTasks> homeTasks({
    required String context,
    String? agencyId,
    bool personal = false,
  }) async {
    if (readingSavedCopy) throw StateError('empty');
    return HomeTasks(
      tasks: [
        const HomeTask(
          id: 'draft-1',
          group: 'ACTION',
          kind: 'CONTINUE_INSPECTION',
          capacity: 'AGENT',
          propertyId: 'p2',
          property: '38 Cairnhill #12-04',
          tenancyId: 't2',
          title: 'Continue the check-in',
          date: '2026-12-01T08:00:00Z',
          dateKind: 'STARTED',
          href: '/inspections/insp-draft',
        ),
        if (includeRenewal)
          const HomeTask(
            id: 'ren-1',
            group: 'COMING_UP',
            kind: 'RENEWAL_DUE',
            capacity: 'AGENT',
            propertyId: 'p3',
            property: 'The Sail #28-02',
            tenancyId: 't3',
            title: 'Lease ends in 42 days',
            person: 'Priya Nair',
            date: '2027-01-15',
            dateKind: 'ENDS',
            href: '/tenancies/t3',
          ),
      ],
      dueDiligence: true,
      dueDiligenceCounts: const (needsYou: 1, waiting: 1, freeLeft: null),
    );
  }

  @override
  Future<List<RenewalReminder>> renewalWork({
    String? agencyId,
    bool personal = false,
  }) async {
    if (readingSavedCopy) throw StateError('empty');
    if (!includeRenewal) return const [];
    return const [
      RenewalReminder(
        id: 'tenancy-3',
        property: 'The Sail #28-02',
        tenant: 'Priya Nair',
        endDate: '2027-01-15',
      ),
    ];
  }

  @override
  Future<List<PropertyWorkItem>> propertyWork({
    String? agencyId,
    String? assigneeId,
    bool personal = false,
    String state = 'active',
  }) async {
    if (readingSavedCopy) throw StateError('empty');
    return const [
      PropertyWorkItem(
        id: 'p2',
        address: '38 Cairnhill #12-04',
        state: 'ACTIVE',
        tenant: 'Tan Wei Ming',
        landlord: 'Kelvin Lim',
        stage: 'CHECK_IN_AWAITING',
        stageLabel: 'Check-in ready',
        reports: 1,
        agencyName: 'PropNex Team',
        leadAgentName: 'Yuxi Lin',
        nextStep: '6 of 6 rooms reviewed',
      ),
      PropertyWorkItem(
        id: 'p3',
        address: 'The Sail #28-02',
        state: 'ACTIVE',
        tenant: 'Priya Nair',
        landlord: 'Kelvin Lim',
        stage: 'RUNNING',
        stageLabel: 'Tenancy running',
        reports: 1,
        agencyName: 'PropNex Team',
        leadAgentName: 'Jac Wong',
        attention: PropertyAttention(openRepairs: 2),
      ),
    ];
  }

  @override
  Future<RoomDetail> room(String inspectionId, String roomId) async {
    if (readingSavedCopy) throw StateError('empty');
    return roomDetail!;
  }

  @override
  Future<StudioOverview> studioOverview({
    String? agencyId,
    bool personal = false,
  }) async {
    if (readingSavedCopy) throw StateError('empty');
    return const StudioOverview(
      stagingEnabled: true,
      stagingUsage: StagingUsage(
        used: 12,
        limit: 60,
        remaining: 48,
        plan: 'PRO',
      ),
      origin: 'https://my.kivilo.app',
      properties: [
        StudioPropertyCard(
          id: 'prop-studio-1',
          address: '38 Cairnhill Rise #12-04',
          country: 'SG',
          currency: 'SGD',
          propertyType: 'PRIVATE_NON_LANDED',
          agencyName: 'PropNex Team',
          hasTenancy: false,
          coverUrl: 'https://kivilo.test/photos/bedroom-after.jpg',
          totalPhotos: 8,
          originalCount: 4,
          enhancedCount: 2,
          stagedCount: 2,
          listing: PropertyListingSummary(
            id: 'lst-1',
            slug: 'cairnhill-12-04',
            published: true,
            listingType: 'RENT',
            askingPrice: 5400,
            views: 128,
            enquiries: 9,
            url: 'https://my.kivilo.app/l/cairnhill-12-04',
          ),
        ),
        StudioPropertyCard(
          id: 'prop-studio-2',
          address: 'The Sail @ Marina Bay #28-02',
          country: 'SG',
          currency: 'SGD',
          propertyType: 'PRIVATE_NON_LANDED',
          agencyName: 'PropNex Team',
          hasTenancy: true,
          coverUrl: 'https://kivilo.test/photos/living-after.jpg',
          totalPhotos: 6,
          originalCount: 3,
          enhancedCount: 2,
          stagedCount: 1,
          listing: PropertyListingSummary(
            id: 'lst-2',
            slug: 'sail-28-02',
            published: true,
            listingType: 'RENT',
            askingPrice: 6200,
            views: 84,
            enquiries: 4,
            url: 'https://my.kivilo.app/l/sail-28-02',
          ),
        ),
      ],
    );
  }

  @override
  Future<InspectionDetail> inspection(String id) async {
    if (readingSavedCopy) throw StateError('empty');
    return InspectionDetail(
      id: 'insp-1',
      tenancyRecordId: 'tenancy-1',
      propertyId: 'prop-1',
      kind: 'CHECK_IN',
      status: 'REVIEW',
      property: '18 Cairnhill Rise, #12-03',
      landlord: 'Kelvin Lim',
      tenant: 'Priya Nair',
      landlordId: 'll-1',
      tenantId: 'tn-1',
      summary: null,
      floorPlans: _samplePlans,
      canEditFloorPlans: true,
      rooms: const [
        RoomSummary(
          id: 'room-1',
          name: 'Living room',
          status: 'REVIEWED',
          items: 6,
          photos: 5,
          videos: 0,
        ),
        RoomSummary(
          id: 'room-2',
          name: 'Master bedroom',
          status: 'REVIEW',
          items: 4,
          photos: 3,
          videos: 0,
        ),
        RoomSummary(
          id: 'room-3',
          name: 'Kitchen',
          status: 'PENDING',
          items: 5,
          photos: 0,
          videos: 0,
        ),
      ],
      signatures: const [],
      findings: const [],
      baselineId: null,
      checkOutId: null,
      shareToken: null,
      shareUrl: null,
      latestAssessment: null,
      assessmentDraftChanged: false,
      maintenanceHistory: const [],
      checkOutItems: const [],
      checkInItems: const [],
    );
  }

  @override
  Future<List<TenancySummary>> tenancyWork({
    String? agencyId,
    bool personal = false,
    String? party,
  }) async {
    if (readingSavedCopy) throw StateError('empty');
    return const [
      TenancySummary(
        id: 'tenancy-1',
        role: 'AGENT',
        propertyId: 'p3',
        property: 'The Sail @ Marina Bay #28-02',
        postalCode: '018983',
        landlord: 'Kelvin Lim',
        tenant: 'Priya Nair',
        startDate: '2025-03-01T00:00:00Z',
        endDate: '2027-02-28T00:00:00Z',
        maintenanceCases: 2,
        inspections: 1,
      ),
      TenancySummary(
        id: 'tenancy-2',
        role: 'AGENT',
        propertyId: 'p2',
        property: '38 Cairnhill Rise #12-04',
        postalCode: '229747',
        landlord: 'Tan Mei Ling',
        tenant: 'Wei Ming Tan',
        startDate: '2026-10-01T00:00:00Z',
        endDate: '2028-09-30T00:00:00Z',
        maintenanceCases: 1,
        inspections: 1,
      ),
    ];
  }

  @override
  Future<TenancyDetail> tenancy(String tenancyId) async {
    if (readingSavedCopy) throw StateError('empty');
    return const TenancyDetail(
      id: 'tenancy-1',
      role: 'AGENT',
      agentMayAgreeCosts: true,
      canEditMinorRepairCap: true,
      canEditAgentAuthority: true,
      minorRepairCap: '200',
    );
  }

  @override
  Future<List<MaintenanceCaseSummary>> maintenanceCases(String tenancyId) async {
    if (readingSavedCopy) throw StateError('empty');
    return const [
      MaintenanceCaseSummary(
        id: 'mc-1',
        title: 'Living room aircon servicing & leak check',
        description: 'Water dripping from fan coil unit during cooling.',
        category: 'AIRCON',
        priority: 'HIGH',
        status: 'IN_PROGRESS',
        repairAttempts: 1,
        asset: 'Mitsubishi Electric Starmex',
      ),
      MaintenanceCaseSummary(
        id: 'mc-2',
        title: 'Washer inlet hose replacement',
        description: 'Replaced cracked supply hose; tested spin cycle.',
        category: 'APPLIANCE',
        priority: 'NORMAL',
        status: 'RESOLVED',
        repairAttempts: 1,
        asset: 'LG Washer Dryer FV1409',
      ),
    ];
  }

  @override
  Future<List<PropertyAssetSummary>> propertyAssets(String propertyId) async {
    if (readingSavedCopy) throw StateError('empty');
    return const [
      PropertyAssetSummary(
        id: 'asset-1',
        name: 'Mitsubishi Electric Starmex',
        category: 'AIRCON',
        repairVisitsLast365Days: 1,
        roomLabel: 'Living room',
        identifier: 'SN-MSZ-9921',
      ),
    ];
  }

  @override
  Future<Map<String, dynamic>> renewal(String tenancyId) async => {
    'property': 'The Sail @ Marina Bay #28-02',
    'tenant': 'Priya Nair',
    'endDate': '2027-01-15T00:00:00Z',
    'monthlyRent': '5200',
    'deposit': '10400',
    'minorRepairCap': '200',
    'country': 'SG',
    'currency': 'SGD',
    'rooms': ['Living room', 'Master bedroom', 'Kitchen', 'Balcony'],
    'collaborators': [
      {'name': 'Jac Wong', 'email': 'jac@propnex.example'},
    ],
  };

  @override
  Future<SupportingDocuments> supportingDocuments(
    String tenancyId, {
    String? ownerId,
  }) async => SupportingDocuments.fromJson({
    'tenancyId': 'tenancy-1',
    'propertyLabel': '18 Cairnhill Rise, #12-03',
    'tenantName': 'Priya Nair',
    'startDate': '2026-10-01T00:00:00Z',
    'endDate': '2028-09-30T00:00:00Z',
    'role': 'agent',
    'canRequest': true,
    'canUpload': false,
    'currentMinorRepairCap': '200',
    'country': 'SG',
    'currency': 'SGD',
    'agreement': {
      'requestId': 'req-ta',
      'files': [
        {
          'id': 'file-ta-1',
          'clientId': 'c-ta-1',
          'fileName': 'Signed Tenancy Agreement 2026.pdf',
          'mimeType': 'application/pdf',
          'byteSize': 412000,
          'submittedAt': '2026-10-01T04:00:00Z',
          'submittedBy': {'id': 'yuxi', 'name': 'Yuxi Lin'},
        },
      ],
      'currentFileId': 'file-ta-1',
      'canUpload': true,
      'canReview': true,
      'terms': null,
      'termsMatchCurrentFile': false,
    },
    'priorConditionReport': {
      'requestId': 'req-prior',
      'files': [
        {
          'id': 'file-prior-1',
          'clientId': 'c-prior-1',
          'fileName': 'Prior Check-In Report 2024.pdf',
          'mimeType': 'application/pdf',
          'byteSize': 348000,
          'submittedAt': '2026-10-02T03:00:00Z',
          'submittedBy': {'id': 'yuxi', 'name': 'Yuxi Lin'},
        },
      ],
      'currentFileId': 'file-prior-1',
      'canUpload': true,
    },
    'requests': [
      {
        'id': 'req-ac',
        'title': 'Quarterly aircon servicing receipt',
        'requestedAt': '2026-11-12T03:00:00Z',
        'requestedBy': {'id': 'yuxi', 'name': 'Yuxi Lin'},
        'canUpload': false,
        'files': [],
      },
    ],
  });

  @override
  Future<PropertyHistory> propertyHistory(
    String propertyId, {
    bool deletions = false,
  }) async {
    if (readingSavedCopy) throw StateError('empty');
    return PropertyHistory(
      address: '38 Cairnhill Rise #12-04',
      events: [
        HistoryEvent(
          id: 'ev-1',
          at: DateTime(2026, 12, 3, 15, 20),
          actorName: 'Yuxi Lin',
          kind: 'ITEM_DELETED',
          summary: 'Removed spare bar stool row from Kitchen',
          bin: BinEntry(
            id: 'bin-1',
            expiresAt: DateTime(2027, 1, 2),
            restorable: true,
          ),
        ),
        HistoryEvent(
          id: 'ev-2',
          at: DateTime(2026, 12, 2, 11, 10),
          actorName: 'Jac Wong',
          kind: 'TENANCY_SHARED',
          summary: 'Shared tenancy access with Jac Wong (PropNex Team)',
        ),
        HistoryEvent(
          id: 'ev-3',
          at: DateTime(2026, 12, 1, 9, 45),
          actorName: 'Yuxi Lin',
          kind: 'ROOM_REVIEWED',
          summary: 'Marked Living room reviewed with 5 photos',
        ),
      ],
    );
  }

  @override
  Future<CddCaseList> cddCases() async => const CddCaseList(
    freeChecksLeft: null,
    cases: [
      CddCaseSummary(
        id: 'cdd-1',
        status: 'COMPLETE',
        clientRole: 'LANDLORD',
        clientName: 'Kelvin Lim',
        property: '38 Cairnhill Rise #12-04',
        openMatches: 0,
        screened: true,
        particularsIn: true,
        idSighted: true,
        riskAssessed: true,
      ),
      CddCaseSummary(
        id: 'cdd-2',
        status: 'NEEDS_REVIEW',
        clientRole: 'TENANT',
        clientName: 'Priya Nair',
        property: 'The Sail @ Marina Bay #28-02',
        openMatches: 0,
        screened: true,
        particularsIn: true,
        idSighted: false,
        riskAssessed: false,
      ),
    ],
  );
}

Future<void> _capture(
  WidgetTester tester,
  GlobalKey boundaryKey,
  String dir,
  String filename,
) async {
  await tester.runAsync(() async {
    final boundary =
        boundaryKey.currentContext!.findRenderObject()! as RenderRepaintBoundary;
    final image = await boundary.toImage(pixelRatio: 2);
    final data = await image.toByteData(format: ui.ImageByteFormat.png);
    final outDir = Directory(dir);
    outDir.createSync(recursive: true);
    final file = File('${outDir.path}/$filename');
    await file.writeAsBytes(data!.buffer.asUint8List());
  });
}

Future<void> _seedPhotoCache(Directory photoDir, Map<String, String> filesByUrl) async {
  photoDir.createSync(recursive: true);
  for (final entry in filesByUrl.entries) {
    final src = File(entry.value);
    if (!src.existsSync()) continue;
    final key = sha256.convert(utf8.encode(PhotoCache.key(entry.key))).toString();
    await src.copy('${photoDir.path}/$key');
  }
}

void main() {
  if (_proofStage.isEmpty && _renderGuides.isEmpty) {
    test('guides_screens_render_test skips unless RENDER_PROOF or RENDER_GUIDES is set', () {
      expect(_proofStage, isEmpty);
      expect(_renderGuides, isEmpty);
    });
    return;
  }

  late Directory photoCacheDir;
  late Future<Directory> Function() originalPhotoDirectory;

  setUpAll(() async {
    await _loadFonts();
    originalPhotoDirectory = PhotoCache.directory;
    photoCacheDir = Directory.systemTemp.createTempSync('kivilo-guide-photo-cache-');
    PhotoCache.directory = () async => photoCacheDir;
    await _seedPhotoCache(photoCacheDir, const {
      'https://kivilo.test/photos/living-after.jpg': '../public/marketing-demo/living-after.jpg',
      'https://kivilo.test/photos/kitchen-after.jpg': '../public/marketing-demo/kitchen-after.jpg',
      'https://kivilo.test/photos/bedroom-after.jpg': '../public/marketing-demo/bedroom-after.jpg',
    });

    FlutterSecureStorage.setMockInitialValues({});
    PackageInfo.setMockInitialValues(
      appName: 'Kivilo',
      packageName: 'one.kivilo.kivilo',
      version: '1.0.0',
      buildNumber: '31',
      buildSignature: '',
    );
    try {
      Supabase.instance.client;
    } catch (_) {
      await Supabase.initialize(
        url: 'https://kivilo.test',
        publishableKey: 'publishable',
        authOptions: FlutterAuthClientOptions(
          localStorage: const SecureSessionStore(),
          pkceAsyncStorage: _MemoryStorage(),
          detectSessionInUri: false,
          autoRefreshToken: false,
        ),
      );
    }
  });

  tearDownAll(() async {
    PhotoCache.directory = originalPhotoDirectory;
    if (photoCacheDir.existsSync()) {
      photoCacheDir.deleteSync(recursive: true);
    }
  });

  if (_proofStage.isNotEmpty) {
    testWidgets('render matched proof screens ($_proofStage)', (tester) async {
      tester.view.devicePixelRatio = 2;
      tester.view.physicalSize = const Size(780, 1688);
      addTearDown(tester.view.reset);

      final outDir = '../build/guides-typography-$_proofStage';
      final api = _RenderApi();

      // 1. Dark Home (top + Support footer)
      final homeKey = GlobalKey();
      await tester.pumpWidget(
        RepaintBoundary(
          key: homeKey,
          child: MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: _withRoboto(buildKiviloTheme()),
            darkTheme: _withRoboto(buildKiviloDarkTheme()),
            themeMode: ThemeMode.dark,
            home: HomeScreen(api: api),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await _capture(tester, homeKey, outDir, 'mobile-home-top.png');

      final verticalScrollable = find
          .byWidgetPredicate(
            (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
          )
          .first;
      await tester.scrollUntilVisible(
        find.text('Privacy & terms'),
        200,
        scrollable: verticalScrollable,
      );
      await tester.pumpAndSettle();
      await _capture(tester, homeKey, outDir, 'mobile-home-support.png');

      // 2. GuidesScreen list + Guide detail + FAQs (loaded with real showcase visuals in after stage)
      final guideImageCache = <String, Uint8List>{};
      if (_proofStage == 'after') {
        final dir = Directory('../public/guides');
        if (dir.existsSync()) {
          for (final entity in dir.listSync().whereType<File>()) {
            if (entity.path.endsWith('.jpg')) {
              final filename = entity.path.split('/').last;
              guideImageCache['/guides/$filename'] = entity.readAsBytesSync();
            }
          }
        }
      }
      ImageProvider? guideImageBuilder(String url) {
        final uriPath = Uri.tryParse(url)?.path ?? url;
        final bytes = guideImageCache[uriPath];
        return bytes == null ? null : MemoryImage(bytes);
      }
      ImageProvider Function(String url)? resolveGuideBuilder =
          guideImageCache.isEmpty
          ? null
          : (url) => guideImageBuilder(url) ?? StoredNetworkImage(url);

      final guidesKey = GlobalKey();
      await tester.pumpWidget(
        RepaintBoundary(
          key: guidesKey,
          child: MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: _withRoboto(buildKiviloTheme()),
            darkTheme: _withRoboto(buildKiviloDarkTheme()),
            themeMode: ThemeMode.dark,
            home: GuidesScreen(
              api: api,
              demoImageBuilder: resolveGuideBuilder,
            ),
          ),
        ),
      );
      if (resolveGuideBuilder != null) {
        await tester.runAsync(() async {
          for (final bytes in guideImageCache.values) {
            await precacheImage(MemoryImage(bytes), guidesKey.currentContext!);
          }
        });
      }
      await tester.pumpAndSettle();
      await _capture(tester, guidesKey, outDir, 'mobile-guides-list.png');

      await tester.tap(find.text('Check-in and Check-out Handovers'));
      await tester.pumpAndSettle();
      await _capture(tester, guidesKey, outDir, 'mobile-guide-detail.png');

      if (_proofStage == 'after') {
        final faqsKey = GlobalKey();
        await tester.pumpWidget(
          RepaintBoundary(
            key: faqsKey,
            child: MaterialApp(
              debugShowCheckedModeBanner: false,
              theme: _withRoboto(buildKiviloTheme()),
              darkTheme: _withRoboto(buildKiviloDarkTheme()),
              themeMode: ThemeMode.dark,
              home: GuidesScreen(
                api: api,
                initialSection: 1,
                demoImageBuilder: resolveGuideBuilder,
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        await tester.tap(
          find.text('Can I edit an inspection after sending it for signature?'),
        );
        await tester.pumpAndSettle();
        await _capture(tester, faqsKey, outDir, 'mobile-faqs.png');
      }

      // 3. SupportChatScreen
      final supportKey = GlobalKey();
      await tester.pumpWidget(
        RepaintBoundary(
          key: supportKey,
          child: MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: _withRoboto(buildKiviloTheme()),
            darkTheme: _withRoboto(buildKiviloDarkTheme()),
            themeMode: ThemeMode.dark,
            home: SupportChatScreen(api: api, enablePolling: false),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await _capture(tester, supportKey, outDir, 'mobile-support-chat.png');

      // 4. SettingsScreen
      final settingsKey = GlobalKey();
      await tester.pumpWidget(
        RepaintBoundary(
          key: settingsKey,
          child: MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: _withRoboto(buildKiviloTheme()),
            darkTheme: _withRoboto(buildKiviloDarkTheme()),
            themeMode: ThemeMode.dark,
            home: SettingsScreen(api: api, trackView: false),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await _capture(tester, settingsKey, outDir, 'mobile-settings.png');
    });
  }

  if (_renderGuides.isNotEmpty) {
    testWidgets('render Light-mode guide product screenshots', (tester) async {
      tester.view.devicePixelRatio = 2;
      tester.view.physicalSize = const Size(780, 1688);
      addTearDown(tester.view.reset);

      const outDir = '../build/guide-renders';
      final demoPhotos = <String, Uint8List>{
        'living': File('../public/marketing-demo/living-after.jpg').readAsBytesSync(),
        'kitchen': File('../public/marketing-demo/kitchen-after.jpg').readAsBytesSync(),
        'bedroom': File('../public/marketing-demo/bedroom-after.jpg').readAsBytesSync(),
      };
      ImageProvider demoBuilder(String url) {
        if (url.contains('kitchen')) return MemoryImage(demoPhotos['kitchen']!);
        if (url.contains('bedroom')) return MemoryImage(demoPhotos['bedroom']!);
        return MemoryImage(demoPhotos['living']!);
      }

      Widget wrapLight(GlobalKey key, Widget home) => RepaintBoundary(
        key: key,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: _withRoboto(buildKiviloTheme()),
          builder: (context, child) => DefaultTextStyle.merge(
            style: const TextStyle(fontFamily: 'Roboto'),
            child: child!,
          ),
          home: home,
        ),
      );

      // 1. Check-in RoomScreen with real room photo & editable rows
      final checkInApi = _RenderApi(
        roomDetail: const RoomDetail(
          id: 'room-living',
          name: 'Living room',
          status: 'REVIEW',
          items: [
            InventoryItem(
              id: 'i1',
              name: 'Sideboard',
              category: 'FURNITURE',
              condition: 'GOOD',
              quantity: 1,
              notes: 'Lower-right door: short pale scuff near handle',
              evidenceCaptureIds: ['cap-1'],
            ),
            InventoryItem(
              id: 'i2',
              name: 'Dining table & 4 chairs',
              category: 'FURNITURE',
              condition: 'GOOD',
              quantity: 1,
              evidenceCaptureIds: ['cap-1'],
            ),
            InventoryItem(
              id: 'i3',
              name: 'Mitsubishi Starmex aircon',
              category: 'APPLIANCE',
              condition: 'GOOD',
              quantity: 1,
              identifier: 'SN-MSZ-9921',
            ),
          ],
          captures: [
            EvidenceCapture(
              id: 'cap-1',
              kind: 'PHOTO',
              url: 'https://kivilo.test/photos/living-after.jpg',
              note: 'Wide view of Living room furniture',
            ),
          ],
        ),
      );
      final roomInKey = GlobalKey();
      await tester.pumpWidget(
        wrapLight(
          roomInKey,
          RoomScreen(
            inspectionId: 'insp-1',
            roomId: 'room-living',
            editable: true,
            property: '38 Cairnhill Rise #12-04',
            inspectionKind: 'CHECK_IN',
            api: checkInApi,
          ),
        ),
      );
      await tester.runAsync(() async {
        await precacheImage(
          StoredNetworkImage('https://kivilo.test/photos/living-after.jpg'),
          roomInKey.currentContext!,
        );
      });
      await tester.pumpAndSettle();
      await _capture(tester, roomInKey, outDir, 'room-checkin.png');

      // 2. Check-out RoomScreen with CheckInReference & baseline comparison
      final checkOutApi = _RenderApi(
        roomDetail: const RoomDetail(
          id: 'room-kitchen',
          name: 'Kitchen',
          status: 'REVIEW',
          items: [
            InventoryItem(
              id: 'o1',
              name: 'Fridge',
              category: 'APPLIANCE',
              condition: 'FAIR',
              quantity: 1,
              identifier: 'LG-GR-B257',
              notes: 'Minor dent near lower freezer corner',
              baselineKey: 'item:fridge-in',
            ),
            InventoryItem(
              id: 'o2',
              name: 'Induction hob & hood',
              category: 'APPLIANCE',
              condition: 'GOOD',
              quantity: 1,
              baselineKey: 'item:hob-in',
            ),
          ],
          captures: [
            EvidenceCapture(
              id: 'cap-out-1',
              kind: 'PHOTO',
              url: 'https://kivilo.test/photos/kitchen-after.jpg',
              note: 'Check-out close-up of kitchen cabinet & fridge',
            ),
          ],
          checkIn: CheckInReference(
            baselineId: 'check-in-1',
            conductedAt: '2025-03-01T03:00:00Z',
            lines: [
              CheckInLine(
                key: 'item:fridge-in',
                name: 'Fridge',
                condition: 'GOOD',
                quantity: 1,
                identifier: 'LG-GR-B257',
                notes: 'Exterior clean; freezer cooling properly',
              ),
              CheckInLine(
                key: 'item:hob-in',
                name: 'Induction hob & hood',
                condition: 'GOOD',
                quantity: 1,
              ),
            ],
            photos: [
              CheckInPhoto(
                id: 'in-p1',
                url: 'https://kivilo.test/photos/kitchen-after.jpg',
                caption: 'Check-in: Fridge exterior clean',
              ),
            ],
          ),
        ),
      );
      final roomOutKey = GlobalKey();
      await tester.pumpWidget(
        wrapLight(
          roomOutKey,
          RoomScreen(
            inspectionId: 'insp-2',
            roomId: 'room-kitchen',
            editable: true,
            property: '38 Cairnhill Rise #12-04',
            inspectionKind: 'CHECK_OUT',
            api: checkOutApi,
          ),
        ),
      );
      await tester.runAsync(() async {
        await precacheImage(
          StoredNetworkImage('https://kivilo.test/photos/kitchen-after.jpg'),
          roomOutKey.currentContext!,
        );
        await precacheImage(
          ResizeImage.resizeIfNeeded(
            184,
            null,
            StoredNetworkImage('https://kivilo.test/photos/kitchen-after.jpg'),
          ),
          roomOutKey.currentContext!,
        );
      });
      await tester.pumpAndSettle();
      await _capture(tester, roomOutKey, outDir, 'room-checkout.png');

      // 3. StudioScreen with active staged campaigns
      final studioKey = GlobalKey();
      await tester.pumpWidget(
        wrapLight(
          studioKey,
          StudioScreen(
            api: _RenderApi(),
            autoShowWalkthrough: false,
            demoImageProviderBuilder: demoBuilder,
          ),
        ),
      );
      await tester.runAsync(() async {
        await precacheImage(
          ResizeImage.resizeIfNeeded(780, null, MemoryImage(demoPhotos['bedroom']!)),
          studioKey.currentContext!,
        );
        await precacheImage(
          ResizeImage.resizeIfNeeded(780, null, MemoryImage(demoPhotos['living']!)),
          studioKey.currentContext!,
        );
        await Future<void>.delayed(const Duration(milliseconds: 50));
      });
      await tester.pumpAndSettle();
      await _capture(tester, studioKey, outDir, 'studio-campaign.png');

      // 4. InspectionScreen scrolled to floor plan + room pins
      final fpKey = GlobalKey();
      await tester.pumpWidget(
        wrapLight(
          fpKey,
          InspectionScreen(
            id: 'insp-1',
            api: _RenderApi(),
            lidarScanner: const _RenderLidar(),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.runAsync(() async {
        await precacheImage(
          MemoryImage(_RenderApi._planBytes),
          fpKey.currentContext!,
        );
      });
      await tester.pumpAndSettle();
      await tester.drag(find.byType(ListView).first, const Offset(0, -560));
      await tester.pumpAndSettle();
      await _capture(tester, fpKey, outDir, 'floor-plan.png');

      // 5. CaptureScreen in offline mode with locally queued photo
      final supportDir = Directory.systemTemp.createTempSync('kivilo-offline-cap-');
      final queue = CaptureQueue(NativeDatabase.memory());
      addTearDown(() async {
        await queue.close();
        if (supportDir.existsSync()) supportDir.deleteSync(recursive: true);
      });
      File('../public/marketing-demo/living-after.jpg').copySync(
        '${supportDir.path}/queued-living.jpg',
      );
      await tester.runAsync(
        () => queue.enqueue(
          PendingCapturesCompanion.insert(
            ownerId: const Value('yuxi'),
            clientId: const Value('client-offline-1'),
            inspectionId: 'insp-1',
            roomId: 'room-living',
            kind: 'PHOTO',
            awaitingMarkup: const Value(false),
            relativePath: 'queued-living.jpg',
            filename: 'queued-living.jpg',
            mimeType: 'image/jpeg',
            sizeBytes: 48200,
            note: const Value('Basement electrical meter cabinet'),
            lastError: const Value('Waiting for mobile signal'),
            createdAt: DateTime(2026, 12, 4, 10, 15),
          ),
        ),
      );
      final offlineApi = _RenderApi(
        roomDetail: const RoomDetail(
          id: 'room-living',
          name: 'Basement Utility',
          status: 'CAPTURING',
          items: [],
          captures: [],
        ),
      )..offlineCopy = true;
      final offlineKey = GlobalKey();
      await tester.pumpWidget(
        wrapLight(
          offlineKey,
          CaptureScreen(
            inspectionId: 'insp-1',
            roomId: 'room-living',
            api: offlineApi,
            queue: queue,
            ownerId: 'yuxi',
            supportDirectory: () async => supportDir,
          ),
        ),
      );
      await tester.runAsync(() async {
        await precacheImage(
          ResizeImage.resizeIfNeeded(
            320,
            null,
            FileImage(File('${supportDir.path}/queued-living.jpg')),
          ),
          offlineKey.currentContext!,
        );
        await Future<void>.delayed(const Duration(milliseconds: 120));
      });
      await tester.pump(const Duration(milliseconds: 400));
      await _capture(tester, offlineKey, outDir, 'offline-queue.png');

      // 6. MaintenanceHubScreen & TenancyScreen (repairs log)
      final hubKey = GlobalKey();
      await tester.pumpWidget(
        wrapLight(hubKey, MaintenanceHubScreen(api: _RenderApi())),
      );
      await tester.pumpAndSettle();
      await _capture(tester, hubKey, outDir, 'maintenance-hub.png');

      final tenancyKey = GlobalKey();
      await tester.pumpWidget(
        wrapLight(
          tenancyKey,
          TenancyScreen(
            api: _RenderApi(),
            tenancy: const TenancySummary(
              id: 'tenancy-1',
              role: 'AGENT',
              propertyId: 'p3',
              property: 'The Sail @ Marina Bay #28-02',
              postalCode: '018983',
              landlord: 'Kelvin Lim',
              tenant: 'Priya Nair',
              startDate: '2025-03-01T00:00:00Z',
              endDate: '2027-02-28T00:00:00Z',
              maintenanceCases: 2,
              inspections: 1,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(
        find.text('Living room aircon servicing & leak check'),
        220,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.pumpAndSettle();
      await _capture(tester, tenancyKey, outDir, 'property-repairs.png');

      // 7. HomeScreen with Renewal reminder & RenewalScreen
      final homeRenewalKey = GlobalKey();
      await tester.pumpWidget(
        wrapLight(
          homeRenewalKey,
          HomeScreen(api: _RenderApi(includeRenewal: true)),
        ),
      );
      await tester.pumpAndSettle();
      await _capture(tester, homeRenewalKey, outDir, 'home-upnext.png');

      final renewalKey = GlobalKey();
      await tester.pumpWidget(
        wrapLight(
          renewalKey,
          RenewalScreen(tenancyId: 'tenancy-3', api: _RenderApi()),
        ),
      );
      await tester.pumpAndSettle();
      await _capture(tester, renewalKey, outDir, 'renewal-screen.png');

      // 8. SupportingDocumentsScreen
      final docsKey = GlobalKey();
      final docsApi = _RenderApi();
      await tester.pumpWidget(
        wrapLight(
          docsKey,
          SupportingDocumentsScreen(
            tenancyId: 'tenancy-1',
            api: docsApi,
            photos: _RenderSupportingPhotos(docsApi),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await _capture(tester, docsKey, outDir, 'supporting-docs.png');

      // 9. HomeScreen with Account Drawer opened + PropertyHistoryScreen
      final drawerHomeKey = GlobalKey();
      await tester.pumpWidget(
        wrapLight(drawerHomeKey, HomeScreen(api: _RenderApi())),
      );
      await tester.pumpAndSettle();
      tester.state<ScaffoldState>(find.byType(Scaffold).first).openDrawer();
      await tester.pumpAndSettle();
      await _capture(tester, drawerHomeKey, outDir, 'drawer-teams.png');

      final historyKey = GlobalKey();
      await tester.pumpWidget(
        wrapLight(
          historyKey,
          PropertyHistoryScreen(propertyId: 'p2', api: _RenderApi()),
        ),
      );
      await tester.pumpAndSettle();
      await _capture(tester, historyKey, outDir, 'property-history.png');

      // 10. CddListScreen
      final cddKey = GlobalKey();
      await tester.pumpWidget(
        wrapLight(cddKey, CddListScreen(api: _RenderApi())),
      );
      await tester.pumpAndSettle();
      await _capture(tester, cddKey, outDir, 'cdd-checks.png');

      // 11. SettingsScreen + ProfileBrandingScreen
      final settingsLightKey = GlobalKey();
      await tester.pumpWidget(
        wrapLight(
          settingsLightKey,
          SettingsScreen(api: _RenderApi(), trackView: false),
        ),
      );
      await tester.pumpAndSettle();
      await _capture(tester, settingsLightKey, outDir, 'settings-appearance.png');

      final brandingKey = GlobalKey();
      await tester.pumpWidget(
        wrapLight(brandingKey, ProfileBrandingScreen(api: _RenderApi())),
      );
      await tester.pumpAndSettle();
      await _capture(tester, brandingKey, outDir, 'profile-branding.png');

      // 12. SignInScreen (prefilled email + code helper)
      final signInKey = GlobalKey();
      await tester.pumpWidget(wrapLight(signInKey, const SignInScreen()));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).first, 'yuxi@kivilo.app');
      await tester.pumpAndSettle();
      await _capture(tester, signInKey, outDir, 'sign-in-otp.png');
    });
  }
}
