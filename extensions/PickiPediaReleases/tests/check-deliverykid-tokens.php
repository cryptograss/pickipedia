<?php
/**
 * Checks for delivery-kid's tokens (src/DeliveryKidTokens.php) and the API that hands them to a bot
 * (src/ApiDeliveryKidTokens.php), runnable without a wiki:
 *   php extensions/PickiPediaReleases/tests/check-deliverykid-tokens.php
 */

require __DIR__ . '/../src/DeliveryKidTokens.php';

use MediaWiki\Extension\PickiPediaReleases\DeliveryKidTokens;

$failures = 0;
function check( bool $ok, string $what ): void {
	global $failures;
	echo ( $ok ? 'ok   ' : 'FAIL ' ) . $what . "\n";
	if ( !$ok ) {
		$failures++;
	}
}

$root = dirname( __DIR__ );

echo "The token, as delivery-kid makes it to check one:\n";
// Made with delivery-kid's own create_upload_token (maybelle-config, delivery-kid/pinning-service/app/auth.py):
// hmac.new(b'shared-key', b'<action>:Harvest-bot:1764838800000', hashlib.sha256).hexdigest()
check(
	DeliveryKidTokens::mint( 'shared-key', 'upload', 'Harvest-bot', 1764838800000 )
		=== 'e6267b82dcb4c32367e09d61289c99a1876eb7e6bbe863216e3ba0fa7e19f616',
	'an upload token'
);
check(
	DeliveryKidTokens::mint( 'shared-key', 'finalize', 'Harvest-bot', 1764838800000 )
		=== '170d46d53373cacdc8ec4ca77667a7e5b3462707d4304378e40cde6e0d32cbe7',
	'a finalize token'
);
check(
	DeliveryKidTokens::mint( 'shared-key', 'upload', 'Harvest-bot', 1764838800000 )
		!== DeliveryKidTokens::mint( 'shared-key', 'finalize', 'Harvest-bot', 1764838800000 ),
	'an upload token is not a finalize token'
);
$now = DeliveryKidTokens::now();
check( abs( $now - (int)( microtime( true ) * 1000 ) ) < 5000, 'its timestamp is now, in milliseconds' );

echo "\nMade in one place:\n";
foreach ( glob( "$root/src/*.php" ) as $file ) {
	if ( basename( $file ) === 'DeliveryKidTokens.php' ) {
		continue;
	}
	check( strpos( file_get_contents( $file ), 'hash_hmac' ) === false,
		basename( $file ) . ' leaves the token to DeliveryKidTokens' );
}

echo "\nThe API, for a bot:\n";
$ext = json_decode( file_get_contents( "$root/extension.json" ), true );
check( ( $ext['APIModules']['deliverykidtokens']['class'] ?? '' )
	=== 'MediaWiki\\Extension\\PickiPediaReleases\\ApiDeliveryKidTokens', 'action=deliverykidtokens is registered' );
check( is_file( "$root/src/ApiDeliveryKidTokens.php" ), 'and its class is there' );
$api = file_get_contents( "$root/src/ApiDeliveryKidTokens.php" );
check( (bool)preg_match( '/function mustBePosted\(\)\s*:\s*bool\s*\{\s*return true;/', $api ),
	'posted only, so a token never sits in a URL' );
check( strpos( $api, "checkUserRightsAny( 'upload-to-delivery-kid' )" ) !== false,
	'nothing for anyone who may not upload to delivery-kid' );
check( (bool)preg_match( "/isAllowed\\( 'finalize-release' \\) \\) \\{\\s*\\\$tokens\\['finalize'\\]/", $api ),
	'a finalize token only for one who may finalize' );
check( ( $ext['GrantPermissions']['deliverykid'] ?? [] )
	=== [ 'upload-to-delivery-kid' => true, 'finalize-release' => true ],
	'a bot password carries both rights only with the deliverykid grant' );
check( isset( $ext['GrantPermissionGroups']['deliverykid'], $ext['GrantRiskGroups']['deliverykid'] ),
	'the grant has its group and its risk, so Special:BotPasswords lists it' );
foreach ( $ext['GroupPermissions'] as $group => $rights ) {
	if ( !empty( $rights['finalize-release'] ) ) {
		check( !empty( $rights['upload-to-delivery-kid'] ), "the $group group may upload what it may finalize" );
	}
}

echo "\nIts words:\n";
$messages = json_decode( file_get_contents( "$root/i18n/en.json" ), true );
foreach ( [ 'apihelp-deliverykidtokens-summary', 'apihelp-deliverykidtokens-example',
	'apierror-pickipediareleases-nodeliverykid', 'grant-deliverykid' ] as $key ) {
	check( isset( $messages[$key] ) && $messages[$key] !== '', $key );
}

echo $failures ? "\n$failures FAILED\n" : "\nAll checks passed.\n";
exit( $failures ? 1 : 0 );
