<?php
/**
 * The picture a shared bacon link shows: /assets/connectome/picture.php?of=<key>, a PNG of 1200 by 630.
 *
 * Drawn when a link is first shared, and kept a day (Justin, #connectome, 24 Dec 2026, 19:14Z: "Wait wait wait - we're
 * _pre-drawing_ every possible picture?"). Rabbithole's public/bacon.html names this address in a link's head, with what
 * the link is of: p:<a picker>, s:<a song>, page:<a page>, or a show's or a record's key in graph.json; and its
 * rabbithole.html dig:<a room>, a rabbithole people are in together, which is kept no longer than SOON. The drawing is
 * tools/card_picture.py's, a program of its own; this decides whether to run it, and keeps what it made.
 *
 * It stands by itself, outside MediaWiki, which has nothing to say about it, and here rather than under /rest.php, which
 * robots.txt closes to the very readers a picture is for.
 *
 * Anyone can ask, so what asking costs has a limit: DRAWING pictures are drawn at a time, each for LONGEST seconds at
 * most, and MOST are kept. Whoever has no turn within PATIENCE gets the picture from before, or the Oracle's; so does a
 * name nobody has. Until the wiki's image has python3 (maybelle-config, docker-wiki) that is everyone.
 */

const ORACLE = '/rabbithole/cards/oracle.png';
const DIG = '/rabbithole/cards/dig.png';         // a dig nobody is in any more, or that can't be drawn
const DAY = 86400;
const SOON = 600;            // a picture short of a photo is drawn again after this
const DRAWING = 2;
const LONGEST = 25;
const PATIENCE = 5;
const MOST = 2000;           // pictures, some 100 KB each
const MOST_PHOTOS = 1000;

/** Whether what is asked for is a dig, which moves on: its picture is good for SOON, not for a day. */
function aDig(): bool {
	return is_string( $_GET['of'] ?? null ) && str_starts_with( $_GET['of'], 'dig:' );
}

function oracle( int $for ): never {
	header( "Cache-Control: public, max-age=$for" );
	header( 'Location: ' . ( aDig() ? DIG : ORACLE ), true, 302 );
	exit;
}

function send( string $file ): never {
	header( 'Content-Type: image/png' );
	header( 'Content-Length: ' . filesize( $file ) );
	header( 'Cache-Control: public, max-age=' . SOON );
	readfile( $file );
	exit;
}

/** The kept picture, if it is not due to be drawn again: a whole one after a day, one short of a photo after ten minutes. */
function fresh( string $whole, string $short ): ?string {
	clearstatcache();
	foreach ( [ [ $whole, aDig() ? SOON : DAY ], [ $short, SOON ] ] as [ $file, $for ] ) {
		if ( is_file( $file ) && time() - filemtime( $file ) < $for ) {
			return $file;
		}
	}
	return null;
}

/** The oldest go where there are more than $most. */
function thin( string $dir, int $most ): void {
	$files = array_filter( glob( "$dir/*" ) ?: [], 'is_file' );
	if ( count( $files ) <= $most ) {
		return;
	}
	$age = [];
	foreach ( $files as $file ) {
		$age[$file] = (int)@filemtime( $file );
	}
	asort( $age );
	foreach ( array_slice( array_keys( $age ), 0, count( $age ) - intdiv( $most * 9, 10 ) ) as $file ) {
		@unlink( $file );
	}
}

$of = $_GET['of'] ?? '';
if ( !is_string( $of ) || $of === '' || strlen( $of ) > 300 || !preg_match( '/^[^\x00-\x1f\x7f]+$/u', $of ) ) {
	oracle( DAY );
}

$kept = sys_get_temp_dir() . '/bacon-pictures';
foreach ( [ 'drawn', 'photos', 'turns' ] as $dir ) {
	if ( !is_dir( "$kept/$dir" ) && !@mkdir( "$kept/$dir", 0700, true ) && !is_dir( "$kept/$dir" ) ) {
		oracle( SOON );
	}
}
$name = "$kept/drawn/" . md5( $of );
[ $whole, $short ] = [ "$name.png", "$name.short.png" ];
if ( $file = fresh( $whole, $short ) ) {
	send( $file );
}

// A turn: one of DRAWING locks. By the time there is one, another reader's asking may have had it drawn.
$turn = null;
for ( $until = microtime( true ) + PATIENCE; !$turn && microtime( true ) < $until; ) {
	for ( $i = 0; $i < DRAWING && !$turn; $i++ ) {
		$lock = fopen( "$kept/turns/$i", 'c' );
		if ( $lock && flock( $lock, LOCK_EX | LOCK_NB ) ) {
			$turn = $lock;
		}
	}
	if ( !$turn ) {
		usleep( 100000 );
	}
	if ( $file = fresh( $whole, $short ) ) {
		send( $file );
	}
}

$code = -1;
if ( $turn ) {
	$new = "$name." . getmypid() . '.new';
	$run = proc_open(
		[ 'timeout', '-k', '2', (string)LONGEST, 'python3', '-I', '-B', dirname( __DIR__, 2 ) . '/tools/card_picture.py',
			'--assets=' . __DIR__, "--key=$of", "--out=$new", "--photos=$kept/photos" ],
		[ [ 'file', '/dev/null', 'r' ], [ 'file', '/dev/null', 'w' ] ],        // what went wrong goes to Apache's log
		$pipes,
		null,
		// a home it can write to: fontconfig keeps its list of fonts there, or reads them all each time
		[ 'PATH' => getenv( 'PATH' ) ?: '/usr/local/bin:/usr/bin:/bin', 'HOME' => $kept, 'LANG' => 'C.UTF-8' ]
	);
	$code = $run ? proc_close( $run ) : -1;
	if ( ( $code === 0 || $code === 4 ) && is_file( $new ) ) {
		rename( $new, $code === 0 ? $whole : $short );
		thin( "$kept/drawn", MOST );
		thin( "$kept/photos", MOST_PHOTOS );
		flock( $turn, LOCK_UN );
		send( $code === 0 ? $whole : $short );
	}
	@unlink( $new );
	flock( $turn, LOCK_UN );
}
if ( $code === 3 ) {
	oracle( SOON );                                                            // no card of that name
}
foreach ( [ $whole, $short ] as $file ) {                                      // no turn, or it failed: what there was before
	if ( is_file( $file ) ) {
		send( $file );
	}
}
oracle( 60 );
