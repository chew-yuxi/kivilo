/// One row on Home: a concrete thing waiting on someone, from `GET /api/v1/home`.
class HomeTask {
  const HomeTask({
    required this.id,
    required this.group,
    required this.kind,
    required this.capacity,
    required this.propertyId,
    required this.property,
    required this.tenancyId,
    required this.title,
    required this.href,
    this.person,
    this.date,
    this.dateKind,
    this.overdue = false,
  });

  final String id;

  /// `ACTION`, `WAITING` or `COMING_UP`.
  final String group;
  final String kind;
  final String capacity;
  final String propertyId;
  final String property;
  final String tenancyId;
  final String title;
  final String? person;

  /// A calendar date for `DEADLINE` and `ENDS`, a timestamp otherwise.
  final String? date;
  final String? dateKind;

  /// Only a real deadline that has passed. Nothing else is ever overdue.
  final bool overdue;

  /// The same paths notifications carry; `notificationScreen` opens them.
  final String href;

  bool get isInspectionReminder => kind == 'CONTINUE_INSPECTION';

  bool isDismissedBy(Set<String> ids) =>
      isInspectionReminder && ids.contains(id);

  factory HomeTask.fromJson(Map<String, dynamic> json) => HomeTask(
    id: json['id'] as String,
    group: json['group'] as String,
    kind: json['kind'] as String,
    capacity: json['capacity'] as String,
    propertyId: json['propertyId'] as String,
    property: json['property'] as String,
    tenancyId: json['tenancyId'] as String,
    title: json['title'] as String,
    person: json['person'] as String?,
    date: json['date'] as String?,
    dateKind: json['dateKind'] as String?,
    overdue: json['overdue'] as bool? ?? false,
    href: json['href'] as String,
  );
}

class HomeSummary {
  const HomeSummary({
    this.reportsInProgress = 0,
    this.reportsAwaitingSignature = 0,
    this.renewalsUpcoming = 0,
    this.renewalsOverdue = 0,
    this.maintenanceOpen = 0,
    this.maintenanceNeedsAction = 0,
  });

  final int reportsInProgress;
  final int reportsAwaitingSignature;
  final int renewalsUpcoming;
  final int renewalsOverdue;
  final int maintenanceOpen;
  final int maintenanceNeedsAction;

  bool get isEmpty =>
      reportsInProgress == 0 &&
      reportsAwaitingSignature == 0 &&
      renewalsUpcoming == 0 &&
      renewalsOverdue == 0 &&
      maintenanceOpen == 0 &&
      maintenanceNeedsAction == 0;

  factory HomeSummary.fromJson(Map<String, dynamic> json) {
    final reports = json['reports'] as Map<String, dynamic>?;
    final renewals = json['renewals'] as Map<String, dynamic>?;
    final maintenance = json['maintenance'] as Map<String, dynamic>?;
    return HomeSummary(
      reportsInProgress: reports?['inProgress'] as int? ?? 0,
      reportsAwaitingSignature: reports?['awaitingSignature'] as int? ?? 0,
      renewalsUpcoming: renewals?['upcoming'] as int? ?? 0,
      renewalsOverdue: renewals?['overdue'] as int? ?? 0,
      maintenanceOpen: maintenance?['open'] as int? ?? 0,
      maintenanceNeedsAction: maintenance?['needsAction'] as int? ?? 0,
    );
  }
}

class HomeTasks {
  const HomeTasks({
    required this.tasks,
    this.summary,
    this.truncated = false,
    this.dueDiligence = false,
    this.dueDiligenceCounts,
  });
  final List<HomeTask> tasks;

  /// High-level counts for the agent Home dashboard grid. Null from older servers or
  /// offline fallback caches, in which case [effectiveSummary] derives counts from [tasks].
  final HomeSummary? summary;

  /// Whether Home offers Due diligence. False from a server that predates it.
  final bool dueDiligence;

  /// Client checks needing the agent, and waiting on clients, when the preview is on.
  /// `freeLeft` is null on Pro, which has no limit.
  final ({int needsYou, int waiting, int? freeLeft})? dueDiligenceCounts;

  /// A source reached the server's bound: counts are "at least", never the whole.
  final bool truncated;

  HomeSummary get effectiveSummary {
    if (summary != null) return summary!;
    final today = DateTime.now().toIso8601String().substring(0, 10);
    var inProgress = 0;
    var awaiting = 0;
    var renewalsUpcoming = 0;
    var renewalsOverdue = 0;
    var maintenanceOpen = 0;
    var maintenanceNeedsAction = 0;
    for (final task in tasks) {
      switch (task.kind) {
        case 'CONTINUE_INSPECTION':
          inProgress++;
        case 'SIGNATURES' || 'SIGN_REPORT':
          awaiting++;
        case 'RENEWAL_DUE':
          if (task.date != null && task.date!.compareTo(today) < 0) {
            renewalsOverdue++;
          } else {
            renewalsUpcoming++;
          }
        case 'REPAIR_REPORTED' || 'REPAIR_COST' || 'REPAIR_CONFIRMATION':
          maintenanceOpen++;
          if (task.group == 'ACTION') maintenanceNeedsAction++;
      }
    }
    return HomeSummary(
      reportsInProgress: inProgress,
      reportsAwaitingSignature: awaiting,
      renewalsUpcoming: renewalsUpcoming,
      renewalsOverdue: renewalsOverdue,
      maintenanceOpen: maintenanceOpen,
      maintenanceNeedsAction: maintenanceNeedsAction,
    );
  }

  List<HomeTask> group(
    String group, {
    Set<String> dismissed = const {},
    bool includeInspectionReminders = true,
  }) =>
      tasks
          .where(
            (task) =>
                task.group == group &&
                !task.isDismissedBy(dismissed) &&
                (includeInspectionReminders || !task.isInspectionReminder),
          )
          .toList();

  factory HomeTasks.fromJson(Map<String, dynamic> json) => HomeTasks(
    tasks: (json['tasks'] as List<dynamic>)
        .map((row) => HomeTask.fromJson(row as Map<String, dynamic>))
        .toList(),
    summary: json['summary'] is Map<String, dynamic>
        ? HomeSummary.fromJson(json['summary'] as Map<String, dynamic>)
        : null,
    truncated: json['truncated'] as bool? ?? false,
    // Older phone caches advertised KYC even while it was being paused.
    dueDiligence: json['clientChecksEnabled'] == true,
    dueDiligenceCounts: switch (json['dueDiligenceCounts']) {
      {'needsYou': final int needsYou, 'waiting': final int waiting} && final Map counts => (
        needsYou: needsYou,
        waiting: waiting,
        freeLeft: counts['freeLeft'] as int?,
      ),
      _ => null,
    },
  );
}
