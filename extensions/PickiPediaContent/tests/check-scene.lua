-- Checks for Module:Scene that need no wiki: what day and hour it is in a scene.
--
-- That is the one thing the module works out for itself. Everything else it does is draw a file that
-- tools/scene_dumb.py wrote (checked there, in tools/test_scene_dumb.py) through MediaWiki's own parser
-- (checked on a running wiki). "Tonight" being the right night in St. Pete and in Nashville at the same
-- moment, through both changes of the clock, is arithmetic, and is checked here.
--
-- Run from the extension root:  lua tests/check-scene.lua
package.path = "./lua/?.lua;" .. package.path

local failures = 0
local function check( name, got, want )
	if got == want then
		print( "  ok   " .. name )
	else
		failures = failures + 1
		print( "  FAIL " .. name .. "\n       wanted " .. tostring( want )
			.. ", got " .. tostring( got ) )
	end
end

-- No mw is defined, here or anywhere in tests/: loading the module and asking it the time (given the
-- hour) must not need one.
local scene = require( 'pickipedia.scene' )
local days, civil, weekday = scene._daysFromCivil, scene._civilFromDays, scene._weekday

print( "\nDays counted from 1970:" )
check( "1 January 1970 is day 0", days( 1970, 1, 1 ), 0 )
check( "18 December 2026 is day 20805", days( 2026, 12, 18 ), 20805 )
check( "which was a Friday", weekday( 20805 ), 5 )
check( "29 February 2028 is a Tuesday", weekday( days( 2028, 2, 29 ) ), 2 )
local broken = 0
for day = days( 2024, 1, 1 ), days( 2031, 1, 1 ) do
	local y, m, d = civil( day )
	if days( y, m, d ) ~= day or m < 1 or m > 12 or d < 1 or d > 31 then broken = broken + 1 end
end
check( "every day from 2024 to 2030 comes back as itself", broken, 0 )

print( "\nThe clocks change at two in the morning, there:" )
local function hours( y, m, d, h ) return days( y, m, d ) * 24 + h end
local at = scene._offsetAt
check( "Nashville in December", at( 'America/Chicago', hours( 2026, 12, 18, 20 ) ), -6 )
check( "Nashville in July", at( 'America/Chicago', hours( 2026, 7, 4, 20 ) ), -5 )
check( "Nashville, the hour before spring forward", at( 'America/Chicago', hours( 2026, 3, 8, 7 ) ), -6 )
check( "Nashville, the hour of spring forward", at( 'America/Chicago', hours( 2026, 3, 8, 8 ) ), -5 )
check( "Nashville, the hour before fall back", at( 'America/Chicago', hours( 2026, 11, 1, 6 ) ), -5 )
check( "Nashville, the hour of fall back", at( 'America/Chicago', hours( 2026, 11, 1, 7 ) ), -6 )
check( "St. Pete, the hour before spring forward", at( 'America/New_York', hours( 2027, 3, 14, 6 ) ), -5 )
check( "St. Pete, the hour of spring forward", at( 'America/New_York', hours( 2027, 3, 14, 7 ) ), -4 )
check( "Phoenix never changes", at( 'America/Phoenix', hours( 2026, 7, 4, 20 ) ), -7 )
check( "a zone not in the table is not guessed", at( 'Mars/Olympus_Mons', hours( 2026, 7, 4, 20 ) ), nil )

print( "\nWhat day it is in a scene, at one moment:" )
local nashville = scene._nowIn( 'America/Chicago', '2026-12-19 04' )
local stpete = scene._nowIn( 'America/New_York', '2026-12-19 04' )
check( "four in the morning UTC is still Friday in Nashville", nashville.day, 20805 )
check( "at ten at night", nashville.hour, 22 )
check( "and eleven at night in St. Pete", stpete.hour, 23 )
local later = scene._nowIn( 'America/Chicago', '2026-12-19 06' )
check( "two hours on it is Saturday in Nashville", later.day, 20806 )
check( "at midnight", later.hour, 0 )
check( "no zone, no day", scene._nowIn( '', '2026-12-19 04' ), nil )
check( "no hour, no day", scene._nowIn( 'America/Chicago', 'tonight' ), nil )

print( "\nA time, as a person says it:" )
check( "19:00", scene._clock( '19:00' ), '7 pm' )
check( "19:30", scene._clock( '19:30' ), '7:30 pm' )
check( "00:00", scene._clock( '00:00' ), '12 am' )
check( "12:05", scene._clock( '12:05' ), '12:05 pm' )
check( "no time", scene._clock( '' ), '' )

print( "\nA picker's tally, in the key's order, a count of none left out:" )
local t = scene._tally( { ur = 2, ps = 43, pr = 3 } )
check( "three Permanent records first", t:find( 'title="3 Permanent records"', 1, true ) ~= nil
	and t:find( 'pp-scene-mark--pr', 1, true ) < t:find( 'pp-scene-mark--ps', 1, true ), true )
check( "and the records not known to be free dotted, last", t:find( 'pp-scene-mark--rest', 1, true )
	> t:find( 'pp-scene-mark--ps', 1, true ) and t:find( '2 records not known to be free', 1, true ) ~= nil, true )
check( "one is said as one", scene._tally( { fs = 1 } ):find( '"1 Full show"', 1, true ) ~= nil, true )
check( "nothing, or not a table, is nothing", scene._tally( {} ) .. scene._tally( nil ), '' )
check( "no Full record where there are none", t:find( 'pp-scene-mark--fr', 1, true ), nil )

print( "\nA day of the weather row:" )
-- Asheville, 22 December 2026, as the NWS gave it on the 20th: a sunny day, then a night of rain.
local sunny = { name = 'Tuesday', words = 'Sunny', icon = 'few', daytime = true }
local wet = { name = 'Tuesday Night', words = 'Rain Likely then Rain', icon = 'nra then nra', daytime = false, pop = 100 }
local signs, rain, said = scene._glanceOf( { day = sunny, night = wet } )
check( "the sun, then the rain", signs, '☀️🌧️' )
check( "its chance of rain", rain, 100 )
check( "whose it is, in words", said, 'Tuesday: Sunny. Tuesday Night: Rain Likely then Rain, 100% chance of precipitation' )
check( "a dry night adds no sign", ( scene._glanceOf( { day = sunny,
	night = { name = 'Tuesday Night', words = 'Clear', icon = 'nskc', daytime = false } } ) ), '☀️' )
check( "a day that turns is told by the sign to plan round", ( scene._glanceOf( { day = { name = 'Wednesday',
	words = 'Sunny then Chance Showers', icon = 'few then shra', daytime = true, pop = 30 } } ) ), '🌦️' )
local showers = { name = 'Wednesday', words = 'Showers', icon = 'shra', daytime = true, pop = 100 }
check( "rain after showers is no second sign", ( scene._glanceOf( { day = showers, night = wet } ) ), '🌦️' )
check( "snow after them is", ( scene._glanceOf( { day = showers,
	night = { name = 'Wednesday Night', words = 'Snow', icon = 'nsn', daytime = false, pop = 80 } } ) ), '🌦️❄️' )
check( "the night's showers, as the NWS names their icon", ( scene._glanceOf( { night = { name = 'Tonight',
	words = 'Chance Showers', icon = 'hi_nshwrs', daytime = false, pop = 50 } } ) ), '🌦️' )
local moon, none = scene._glanceOf( { night = { name = 'Tonight', words = 'Clear', icon = 'nskc', daytime = false } } )
check( "a night alone: the moon", moon, '🌙' )
check( "and no rain is no rain", none, nil )

print( "\nWhat is in force, said only where it is a watch or a warning:" )
check( "a statement is not", scene._isAlert( 'Rip Current Statement' ), false )
check( "nor an advisory", scene._isAlert( 'Small Craft Advisory' ), false )
check( "a watch is", scene._isAlert( 'Flood Watch' ), true )
check( "a warning is", scene._isAlert( 'Tornado Warning' ), true )
check( "a name that only holds the letters is not", scene._isAlert( 'Watching Brief' ), false )

print( "\nThe scene nearest you, in brief:" )
local places = scene._scenesFrom( 'Asheville (35.570972,-82.552725);St. Pete (27.762727,-82.644131); ;Nowhere' )
check( "two with a place, and what has none left out", #places, 2 )
check( "a name with a stop in it", places[2].name .. ' ' .. places[2].lat .. ' ' .. places[2].lon, 'St. Pete 27.762727 -82.644131' )
check( "none is none", #scene._scenesFrom( nil ), 0 )
local over = scene._isOver
check( "on until its end", over( { start = '17:30', ['end'] = '19:30' }, 19 ), false )
check( "and then over", over( { start = '17:30', ['end'] = '19:30' }, 20 ), true )
check( "an end after midnight is the next day's", over( { start = '21:00', ['end'] = '00:30' }, 24 ), false )
check( "with no end, three hours", over( { start = '13:00', ['end'] = '' }, 16 ), true )
check( "with no time, not over", over( { start = '', ['end'] = '' }, 26 ), false )
local function event( day, start, kind, status ) return { day = day, start = start, kind = kind or 'show', status = status, known = {} } end
local tonight = { event( 9, '20:00' ), event( 10, '13:00' ), event( 10, '18:00' ), event( 10, '19:00' ), event( 10, '20:00', 'jam' ),
	event( 10, '21:00', 'show', 'cancelled' ), event( 10, '22:00' ), event( 11, '18:00' ) }
local day, shown, count = scene._nextNight( tonight, { day = 10, night = 10, hour = 17 }, 2 )
check( "tonight, less what is over or off", day .. ' ' .. count, '10 4' )
check( "a jam gets in, and the hours run forward", shown[1].start .. ' ' .. shown[2].start, '18:00 20:00' )
day, shown, count = scene._nextNight( tonight, { day = 11, night = 10, hour = 2 }, 3 )
check( "when tonight is over, the next night with anything on", day .. ' ' .. count, '11 1' )
local afternoon = { event( 10, '14:00' ), event( 10, '18:00' ), event( 10, '19:00' ), event( 10, '20:00' ) }
afternoon[4].title = 'CLOSED for the holidays'
day, shown, count = scene._nextNight( afternoon, { day = 10, night = 10, hour = 12 }, 2 )
check( "an evening goes before an afternoon, and closed is no event", shown[1].start .. ' ' .. shown[2].start .. ' ' .. count, '18:00 19:00 3' )
check( "and nothing ahead is nothing", ( scene._nextNight( {}, { day = 10, night = 10, hour = 17 }, 2 ) ), nil )

if failures > 0 then
	print( "\n" .. failures .. " failed" )
	os.exit( 1 )
end
print( "\nall passed" )
