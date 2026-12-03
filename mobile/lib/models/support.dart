class SupportChatMessage {
  const SupportChatMessage({
    required this.id,
    required this.author,
    required this.body,
    required this.createdAt,
  });

  final String id;
  final String author; // CUSTOMER | ASSISTANT | STAFF
  final String body;
  final DateTime createdAt;

  bool get isCustomer => author == 'CUSTOMER';
  bool get isStaff => author == 'STAFF';

  factory SupportChatMessage.fromJson(Map<String, dynamic> json) =>
      SupportChatMessage(
        id: json['id'] as String,
        author: json['author'] as String? ?? 'ASSISTANT',
        body: json['body'] as String? ?? '',
        createdAt: DateTime.parse(json['createdAt'] as String),
      );
}

class SupportCaseDetail {
  const SupportCaseDetail({
    required this.id,
    required this.subject,
    required this.status,
    required this.handedOff,
    required this.createdAt,
    required this.updatedAt,
    required this.messages,
  });

  final String id;
  final String subject;
  final String status;
  final bool handedOff;
  final DateTime createdAt;
  final DateTime updatedAt;
  final List<SupportChatMessage> messages;

  factory SupportCaseDetail.fromJson(Map<String, dynamic> json) =>
      SupportCaseDetail(
        id: json['id'] as String,
        subject: json['subject'] as String? ?? 'Kivilo Support',
        status: json['status'] as String? ?? 'OPEN',
        handedOff: json['handedOff'] == true,
        createdAt: DateTime.parse(json['createdAt'] as String),
        updatedAt: DateTime.parse(json['updatedAt'] as String),
        messages: (json['messages'] as List<dynamic>? ?? const [])
            .map((e) => SupportChatMessage.fromJson(e as Map<String, dynamic>))
            .toList(),
      );
}

class SupportCaseSummary {
  const SupportCaseSummary({
    required this.id,
    required this.subject,
    required this.status,
    required this.handedOff,
    required this.updatedAt,
    required this.messageCount,
  });

  final String id;
  final String subject;
  final String status;
  final bool handedOff;
  final DateTime updatedAt;
  final int messageCount;

  factory SupportCaseSummary.fromJson(Map<String, dynamic> json) =>
      SupportCaseSummary(
        id: json['id'] as String,
        subject: json['subject'] as String? ?? 'Kivilo Support',
        status: json['status'] as String? ?? 'OPEN',
        handedOff: json['handedOff'] == true,
        updatedAt: DateTime.parse(json['updatedAt'] as String),
        messageCount: (json['messageCount'] as num?)?.toInt() ?? 0,
      );
}

class SupportOverview {
  const SupportOverview({
    required this.assistantEnabled,
    required this.assistantName,
    required this.activeCase,
    required this.cases,
  });

  final bool assistantEnabled;
  final String assistantName;
  final SupportCaseDetail? activeCase;
  final List<SupportCaseSummary> cases;

  factory SupportOverview.fromJson(Map<String, dynamic> json) {
    final meta = json['meta'] as Map<String, dynamic>? ?? const {};
    return SupportOverview(
      assistantEnabled: meta['assistantEnabled'] == true,
      assistantName: meta['assistantName'] as String? ?? 'Kivilo AI',
      activeCase: json['activeCase'] == null
          ? null
          : SupportCaseDetail.fromJson(
              json['activeCase'] as Map<String, dynamic>,
            ),
      cases: (json['cases'] as List<dynamic>? ?? const [])
          .map((e) => SupportCaseSummary.fromJson(e as Map<String, dynamic>))
          .toList(),
    );
  }
}
