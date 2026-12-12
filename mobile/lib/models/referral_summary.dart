/// Agent-to-agent referral state returned by `GET /api/v1/referrals`.
class ReferralSummary {
  const ReferralSummary({
    required this.code,
    required this.shareUrl,
    required this.whatsappText,
    this.welcomeCredits = 3,
    this.rewardCredits = 5,
    this.rewardedCount = 0,
    this.pendingCount = 0,
    this.totalEarnedCredits = 0,
    this.maxRewarded = 20,
    this.claimedCode,
    this.canClaim = false,
  });

  final String code;
  final String shareUrl;
  final String whatsappText;
  final int welcomeCredits;
  final int rewardCredits;
  final int rewardedCount;
  final int pendingCount;
  final int totalEarnedCredits;
  final int maxRewarded;
  final String? claimedCode;
  final bool canClaim;

  factory ReferralSummary.fromJson(Map<String, dynamic> json) => ReferralSummary(
    code: (json['code'] as String? ?? '').trim(),
    shareUrl: (json['shareUrl'] as String? ?? '').trim(),
    whatsappText: (json['whatsappText'] as String? ?? '').trim(),
    welcomeCredits: (json['welcomeCredits'] as num?)?.toInt() ?? 3,
    rewardCredits: (json['rewardCredits'] as num?)?.toInt() ?? 5,
    rewardedCount: (json['rewardedCount'] as num?)?.toInt() ?? 0,
    pendingCount: (json['pendingCount'] as num?)?.toInt() ?? 0,
    totalEarnedCredits: (json['totalEarnedCredits'] as num?)?.toInt() ?? 0,
    maxRewarded: (json['maxRewarded'] as num?)?.toInt() ?? 20,
    claimedCode: (json['claimedCode'] as String?)?.trim(),
    canClaim: json['canClaim'] == true,
  );
}

/// Response returned by `POST /api/v1/referrals/claim`.
class ReferralClaimResult {
  const ReferralClaimResult({
    required this.referralId,
    required this.code,
    required this.creditsGranted,
    required this.alreadyClaimed,
    this.summary,
  });

  final String referralId;
  final String code;
  final int creditsGranted;
  final bool alreadyClaimed;
  final ReferralSummary? summary;

  factory ReferralClaimResult.fromJson(Map<String, dynamic> json) =>
      ReferralClaimResult(
        referralId: json['referralId'] as String? ?? '',
        code: (json['code'] as String? ?? '').trim(),
        creditsGranted: (json['creditsGranted'] as num?)?.toInt() ?? 0,
        alreadyClaimed: json['alreadyClaimed'] == true,
        summary: json['summary'] is Map<String, dynamic>
            ? ReferralSummary.fromJson(json['summary'] as Map<String, dynamic>)
            : null,
      );
}
