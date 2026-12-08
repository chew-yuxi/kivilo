import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/services/api_failure.dart';

void main() {
  test('a failure written for people is shown as it is', () {
    expect(
      plainError(const ApiFailure('You have been signed out.', 401)),
      'You have been signed out.',
    );
  });

  test('a server refusal is put into words', () {
    final request = RequestOptions(path: '/api/v1/x');
    final refusal = DioException(
      requestOptions: request,
      response: Response(
        requestOptions: request,
        statusCode: 409,
        data: {'error': 'report_frozen'},
      ),
    );
    expect(
      plainError(refusal),
      'This report has been sent for signature and cannot be changed.',
    );
  });

  test('a notice for a replaced item explains why it cannot be accepted', () {
    final request = RequestOptions(
      path: '/api/v1/addenda/notice/acknowledgement',
    );
    final refusal = DioException(
      requestOptions: request,
      response: Response(
        requestOptions: request,
        statusCode: 409,
        data: {'error': 'move_in_defect_stale_target'},
      ),
    );
    expect(
      plainError(refusal),
      'This item has since been replaced or removed. The notice cannot be agreed, but you can still dispute it.',
    );
  });

  /// Says what happened, never where to buy: store rules forbid pointing an app user at
  /// a purchase made outside the store.
  test('a plan limit is explained without selling anything', () {
    final request = RequestOptions(path: '/api/v1/inspections');
    final refusal = DioException(
      requestOptions: request,
      response: Response(
        requestOptions: request,
        statusCode: 403,
        data: {'error': 'plan_limit'},
      ),
    );
    final message = plainError(refusal);
    expect(
      message,
      startsWith("Your plan's active properties are all in use."),
    );
    expect(
      message,
      isNot(
        matches(RegExp(r'upgrade|buy|S\$|website|pro\b', caseSensitive: false)),
      ),
    );
  });

  /// "Bad state: ..." or a file path means nothing to an agent.
  test('a programmer error never reaches the screen', () {
    expect(
      plainError(StateError('Capture lease changed before registration')),
      'Something went wrong. Please try again.',
    );
  });

  test('every curated server message is shown instead of generic Error 4xx', () {
    Response<dynamic> resp(int status, Map<String, dynamic> body) => Response(
      requestOptions: RequestOptions(path: '/api/v1/x'),
      statusCode: status,
      data: body,
    );
    DioException err(int status, Map<String, dynamic> body) => DioException(
      requestOptions: RequestOptions(path: '/api/v1/x'),
      response: resp(status, body),
    );

    expect(
      plainError(
        err(403, {
          'error': 'staging_limit_reached',
          'message': 'You have used your free staging credit.',
        }),
      ),
      'You have used your free staging credit.',
    );
    expect(
      plainError(
        err(400, {
          'error': 'invalid_request',
          'message': 'The landlord and tenant need different email addresses',
        }),
      ),
      'The landlord and tenant need different email addresses',
    );
    expect(
      plainError(
        err(409, {
          'error': 'signing_changed',
          'message': 'Someone has already signed this report.',
        }),
      ),
      'Someone has already signed this report.',
    );
    expect(
      plainError(
        err(429, {
          'error': 'rate_limited',
          'message': 'Too many address lookups. Wait a minute.',
        }),
      ),
      'Too many address lookups. Wait a minute.',
    );
    // Future unknown server code carrying a message still displays its message verbatim.
    expect(
      plainError(
        err(409, {
          'error': 'future_domain_error',
          'message': 'A clear future server explanation.',
        }),
      ),
      'A clear future server explanation.',
    );
    // Unknown server code without a message hides the raw machine code.
    final unknown = plainError(err(409, {'error': 'mystery_code'}));
    expect(unknown, isNot(contains('mystery_code')));
    expect(unknown, contains('Error 409'));

    // DioException carrying an ApiFailure preserves it directly.
    final embedded = DioException(
      requestOptions: RequestOptions(path: '/api/v1/x'),
      error: const ApiFailure('Custom service failure.', 503),
    );
    expect(plainError(embedded), 'Custom service failure.');

    // Quota / billing server messages mentioning store-restricted upgrade copy are redacted.
    final restricted = plainError(
      err(403, {
        'error': 'staging_limit_reached',
        'message': 'Upgrade on my.kivilo.app for Pro access.',
      }),
    );
    expect(restricted, isNot(contains('my.kivilo.app')));
    expect(restricted, isNot(contains('Upgrade')));
    expect(restricted, contains('staging credit'));
  });
}
