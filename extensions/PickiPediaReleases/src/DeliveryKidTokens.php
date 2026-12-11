<?php
/**
 * The tokens delivery-kid takes from the wiki: an HMAC of "<action>:<username>:<timestamp>" under the key the two
 * share ($wgDeliveryKidApiKey), the timestamp in milliseconds. delivery-kid makes the same one to check it
 * (maybelle-config, delivery-kid/pinning-service/app/auth.py: create_upload_token, verify_upload_token), and turns it
 * away once the timestamp is older than its max_timestamp_drift_seconds.
 *
 * Made in one place for the two who hand them out: the page view of a ReleaseDraft or a delivery form (Hooks.php,
 * SpecialDeliverRecord.php and its kin), and the API, for a bot that never views a page (ApiDeliveryKidTokens.php).
 *
 * @file
 * @ingroup Extensions
 */

namespace MediaWiki\Extension\PickiPediaReleases;

class DeliveryKidTokens {

	/**
	 * @param string $apiKey The key the wiki and delivery-kid share
	 * @param string $action "upload" (to staging) or "finalize" (pin a draft)
	 * @param string $username The wiki user it's for, as delivery-kid will be told
	 * @param int $timestamp Milliseconds since the epoch, as delivery-kid will be told
	 * @return string
	 */
	public static function mint( string $apiKey, string $action, string $username, int $timestamp ): string {
		return hash_hmac( 'sha256', "{$action}:{$username}:{$timestamp}", $apiKey );
	}

	/**
	 * Now, as delivery-kid reads a token's timestamp.
	 *
	 * @return int
	 */
	public static function now(): int {
		return (int)( microtime( true ) * 1000 );
	}
}
