/// Structured fields and clause flags extracted from an uploaded Tenancy
/// Agreement PDF or page photos by `POST /api/v1/agreements/extract`.
class AgreementExtractedData {
  const AgreementExtractedData({
    this.addressLine1,
    this.unit,
    this.postalCode,
    this.country,
    this.propertyType,
    this.landlordName,
    this.landlordEmail,
    this.tenantName,
    this.tenantEmail,
    this.startDate,
    this.endDate,
    this.monthlyRent,
    this.deposit,
    this.minorRepairCap,
    this.currency,
    this.airconServicing,
  });

  final String? addressLine1;
  final String? unit;
  final String? postalCode;
  final String? country;
  final String? propertyType;
  final String? landlordName;
  final String? landlordEmail;
  final String? tenantName;
  final String? tenantEmail;
  final String? startDate;
  final String? endDate;
  final num? monthlyRent;
  final num? deposit;
  final num? minorRepairCap;
  final String? currency;
  final String? airconServicing;

  bool get hasAnyFields =>
      _hasText(addressLine1) ||
      _hasText(unit) ||
      _hasText(postalCode) ||
      _hasText(landlordName) ||
      _hasText(landlordEmail) ||
      _hasText(tenantName) ||
      _hasText(tenantEmail) ||
      _hasText(startDate) ||
      _hasText(endDate) ||
      monthlyRent != null ||
      deposit != null ||
      minorRepairCap != null ||
      _hasText(airconServicing);

  /// Formats a numeric amount cleanly for form fields (no trailing `.0`).
  static String? formatAmount(num? value) {
    if (value == null) return null;
    if (value is int || value == value.roundToDouble()) {
      return value.toInt().toString();
    }
    return value.toStringAsFixed(2);
  }

  /// Formats a numeric amount with thousands commas for human-readable review cards.
  static String? formatDisplayAmount(num? value) {
    final raw = formatAmount(value);
    if (raw == null) return null;
    final parts = raw.split('.');
    final whole = parts[0].replaceAllMapped(
      RegExp(r'(\d)(?=(\d{3})+(?!\d))'),
      (m) => '${m[1]},',
    );
    return parts.length > 1 ? '$whole.${parts[1]}' : whole;
  }

  static const _months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];

  /// Formats `YYYY-MM-DD` into `1 Jan 2026` for human-readable summary rows.
  static String? formatDisplayDate(String? raw) {
    final dt = parseIsoDate(raw);
    if (dt == null) return raw;
    return '${dt.day} ${_months[dt.month - 1]} ${dt.year}';
  }

  /// Parses a `YYYY-MM-DD` string into a local date without timezone drift.
  static DateTime? parseIsoDate(String? raw) {
    if (raw == null) return null;
    final match = RegExp(r'^(\d{4})-(\d{2})-(\d{2})').firstMatch(raw.trim());
    if (match == null) return null;
    final year = int.tryParse(match.group(1)!);
    final month = int.tryParse(match.group(2)!);
    final day = int.tryParse(match.group(3)!);
    if (year == null || month == null || day == null) return null;
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return DateTime(year, month, day);
  }

  static bool _hasText(String? value) => value != null && value.trim().isNotEmpty;

  static String? _str(Object? value) {
    if (value is! String) return null;
    final trimmed = value.trim();
    return trimmed.isEmpty ? null : trimmed;
  }

  static num? _num(Object? value) {
    if (value is num) return value;
    if (value is String) {
      final cleaned = value.trim().replaceAll(',', '');
      return num.tryParse(cleaned);
    }
    return null;
  }

  factory AgreementExtractedData.fromJson(Map<String, dynamic> json) =>
      AgreementExtractedData(
        addressLine1: _str(json['addressLine1']),
        unit: _str(json['unit']),
        postalCode: _str(json['postalCode']),
        country: _str(json['country'])?.toUpperCase(),
        propertyType: _str(json['propertyType'])?.toUpperCase(),
        landlordName: _str(json['landlordName']),
        landlordEmail: _str(json['landlordEmail'])?.toLowerCase(),
        tenantName: _str(json['tenantName']),
        tenantEmail: _str(json['tenantEmail'])?.toLowerCase(),
        startDate: _str(json['startDate']),
        endDate: _str(json['endDate']),
        monthlyRent: _num(json['monthlyRent']),
        deposit: _num(json['deposit']),
        minorRepairCap: _num(json['minorRepairCap']),
        currency: _str(json['currency'])?.toUpperCase(),
        airconServicing: _str(json['airconServicing']),
      );
}

class AgreementFlag {
  const AgreementFlag({
    required this.title,
    required this.detail,
    this.clauseRef,
    this.severity = 'warning',
  });

  final String title;
  final String detail;
  final String? clauseRef;
  final String severity;

  bool get isWarning => severity != 'info';

  factory AgreementFlag.fromJson(Map<String, dynamic> json) {
    final ref = json['clauseRef'];
    return AgreementFlag(
      title: (json['title'] as String? ?? '').trim(),
      detail: (json['detail'] as String? ?? '').trim(),
      clauseRef: ref is String && ref.trim().isNotEmpty ? ref.trim() : null,
      severity: (json['severity'] as String? ?? 'warning').trim().toLowerCase(),
    );
  }
}

class AgreementExtractResult {
  const AgreementExtractResult({
    required this.extracted,
    this.flags = const [],
    this.source = 'pdf',
    this.disclaimer = defaultDisclaimer,
  });

  static const defaultDisclaimer =
      'Heads up from the agreement. Check before signing (not legal advice).';

  final AgreementExtractedData extracted;
  final List<AgreementFlag> flags;
  final String source;
  final String disclaimer;

  factory AgreementExtractResult.fromJson(Map<String, dynamic> json) {
    final rawExtracted = json['extracted'];
    final rawFlags = json['flags'];
    final rawDisclaimer = json['disclaimer'];
    return AgreementExtractResult(
      extracted: rawExtracted is Map<String, dynamic>
          ? AgreementExtractedData.fromJson(rawExtracted)
          : const AgreementExtractedData(),
      flags: rawFlags is List
          ? [
              for (final item in rawFlags)
                if (item is Map<String, dynamic>)
                  AgreementFlag.fromJson(item),
            ]
          : const [],
      source: (json['source'] as String? ?? 'pdf').trim(),
      disclaimer:
          rawDisclaimer is String && rawDisclaimer.trim().isNotEmpty
          ? rawDisclaimer.trim()
          : defaultDisclaimer,
    );
  }
}
