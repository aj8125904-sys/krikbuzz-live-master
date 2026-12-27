import { asc, desc, eq, and } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auctionBids,
  auctionPlayers,
  auctionRooms,
  auctionTeams,
  players,
  auditLogs,
} from '../db/schema.ts';
import { classifyAuctionSet, getAuctionIncrement } from '../lib/auctionRules.ts';
import type {
  AuctionBidState,
  AuctionPlayerState,
  AuctionRoomState,
  AuctionRoomSummary,
  AuctionTeamState,
  PlayerCatalogItem,
} from '../shared/types.ts';
import { broadcastBus } from './broadcastBus.ts';

export const DEFAULT_AUCTION_ROOM_ID = 'premier-2026';

export const SEED_PLAYERS_CATALOG = [
  // ---- India ----
  { id: 'p-aarav-sharma', name: 'Aarav Sharma', shortName: 'A. Sharma', country: 'India', teamShort: 'MUM', role: 'Batter', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm offbreak', rating: 884, matchesPlayed: 112, careerRuns: 4120, careerWickets: 4, battingAvg: 448, strikeRate: 1465, economy: 820, basePriceLakhs: 200 },
  { id: 'p-siddharth-reddy', name: 'Siddharth Reddy', shortName: 'S. Reddy', country: 'India', teamShort: 'BLR', role: 'Batter', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm medium', rating: 862, matchesPlayed: 98, careerRuns: 3560, careerWickets: 9, battingAvg: 412, strikeRate: 1412, economy: 860, basePriceLakhs: 200 },
  { id: 'p-arjun-menon', name: 'Arjun Menon', shortName: 'A. Menon', country: 'India', teamShort: 'MUM', role: 'Bowler', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm fast', rating: 851, matchesPlayed: 88, careerRuns: 215, careerWickets: 124, battingAvg: 124, strikeRate: 980, economy: 695, basePriceLakhs: 200 },
  { id: 'p-rohan-kulkarni', name: 'Rohan Kulkarni', shortName: 'R. Kulkarni', country: 'India', teamShort: 'MUM', role: 'All-Rounder', battingStyle: 'Left-hand bat', bowlingStyle: 'Left-arm orthodox', rating: 840, matchesPlayed: 94, careerRuns: 1980, careerWickets: 82, battingAvg: 334, strikeRate: 1388, economy: 718, basePriceLakhs: 150 },
  { id: 'p-vikram-shetty', name: 'Vikram Shetty', shortName: 'V. Shetty', country: 'India', teamShort: 'BLR', role: 'Wicketkeeper', battingStyle: 'Right-hand bat', bowlingStyle: 'None', rating: 826, matchesPlayed: 79, careerRuns: 2310, careerWickets: 0, battingAvg: 368, strikeRate: 1524, economy: 0, basePriceLakhs: 150 },
  { id: 'p-harpreet-singh', name: 'Harpreet Singh', shortName: 'H. Singh', country: 'India', teamShort: 'BLR', role: 'Bowler', battingStyle: 'Left-hand bat', bowlingStyle: 'Left-arm fast', rating: 818, matchesPlayed: 74, careerRuns: 184, careerWickets: 102, battingAvg: 112, strikeRate: 1050, economy: 742, basePriceLakhs: 150 },
  { id: 'p-ishaan-verma', name: 'Ishaan Verma', shortName: 'I. Verma', country: 'India', teamShort: 'MUM', role: 'Batter', battingStyle: 'Left-hand bat', bowlingStyle: 'None', rating: 839, matchesPlayed: 83, careerRuns: 2790, careerWickets: 0, battingAvg: 382, strikeRate: 1492, economy: 0, basePriceLakhs: 150 },
  { id: 'p-devansh-patel', name: 'Devansh Patel', shortName: 'D. Patel', country: 'India', teamShort: 'MUM', role: 'All-Rounder', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm fast-medium', rating: 812, matchesPlayed: 68, careerRuns: 1490, careerWickets: 59, battingAvg: 298, strikeRate: 1546, economy: 812, basePriceLakhs: 150 },
  { id: 'p-karan-malhotra', name: 'Karan Malhotra', shortName: 'K. Malhotra', country: 'India', teamShort: 'BLR', role: 'Batter', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm offbreak', rating: 805, matchesPlayed: 71, careerRuns: 2140, careerWickets: 11, battingAvg: 356, strikeRate: 1364, economy: 790, basePriceLakhs: 100 },
  { id: 'p-pranav-iyer', name: 'Pranav Iyer', shortName: 'P. Iyer', country: 'India', teamShort: 'MUM', role: 'Bowler', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm offbreak', rating: 792, matchesPlayed: 64, careerRuns: 290, careerWickets: 84, battingAvg: 145, strikeRate: 1120, economy: 688, basePriceLakhs: 100 },
  { id: 'p-deepak-chawla', name: 'Deepak Chawla', shortName: 'D. Chawla', country: 'India', teamShort: 'BLR', role: 'Bowler', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm medium-fast', rating: 785, matchesPlayed: 58, careerRuns: 210, careerWickets: 72, battingAvg: 130, strikeRate: 1180, economy: 755, basePriceLakhs: 100 },
  { id: 'p-kabir-nair', name: 'Kabir Nair', shortName: 'K. Nair', country: 'India', teamShort: 'DEL', role: 'Wicketkeeper', battingStyle: 'Left-hand bat', bowlingStyle: 'None', rating: 778, matchesPlayed: 52, careerRuns: 1420, careerWickets: 0, battingAvg: 318, strikeRate: 1396, economy: 0, basePriceLakhs: 100 },
  { id: 'p-samarth-rao', name: 'Samarth Rao', shortName: 'S. Rao', country: 'India', teamShort: 'MUM', role: 'All-Rounder', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm legbreak', rating: 772, matchesPlayed: 49, careerRuns: 980, careerWickets: 46, battingAvg: 264, strikeRate: 1335, economy: 774, basePriceLakhs: 75 },
  { id: 'p-karthik-gowda', name: 'Karthik Gowda', shortName: 'K. Gowda', country: 'India', teamShort: 'BLR', role: 'All-Rounder', battingStyle: 'Left-hand bat', bowlingStyle: 'Left-arm medium', rating: 764, matchesPlayed: 46, careerRuns: 840, careerWickets: 41, battingAvg: 242, strikeRate: 1302, economy: 792, basePriceLakhs: 75 },
  { id: 'p-anirudh-bose', name: 'Anirudh Bose', shortName: 'A. Bose', country: 'India', teamShort: 'DEL', role: 'Batter', battingStyle: 'Right-hand bat', bowlingStyle: 'None', rating: 758, matchesPlayed: 42, careerRuns: 1185, careerWickets: 0, battingAvg: 325, strikeRate: 1418, economy: 0, basePriceLakhs: 75 },
  { id: 'p-harsh-joshi', name: 'Harsh Joshi', shortName: 'H. Joshi', country: 'India', teamShort: 'CSK', role: 'Batter', battingStyle: 'Right-hand bat', bowlingStyle: 'None', rating: 782, matchesPlayed: 56, careerRuns: 1680, careerWickets: 0, battingAvg: 342, strikeRate: 1435, economy: 0, basePriceLakhs: 100 },
  { id: 'p-nikhil-deshmukh', name: 'Nikhil Deshmukh', shortName: 'N. Deshmukh', country: 'India', teamShort: 'MUM', role: 'Bowler', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm fast-medium', rating: 760, matchesPlayed: 44, careerRuns: 145, careerWickets: 58, battingAvg: 115, strikeRate: 1040, economy: 768, basePriceLakhs: 75 },
  { id: 'p-yashwant-gill', name: 'Yashwant Gill', shortName: 'Y. Gill', country: 'India', teamShort: 'MUM', role: 'Batter', battingStyle: 'Right-hand bat', bowlingStyle: 'None', rating: 798, matchesPlayed: 61, careerRuns: 2040, careerWickets: 0, battingAvg: 392, strikeRate: 1385, economy: 0, basePriceLakhs: 100 },
  { id: 'p-rishabh-tiwari', name: 'Rishabh Tiwari', shortName: 'R. Tiwari', country: 'India', teamShort: 'BLR', role: 'Wicketkeeper', battingStyle: 'Left-hand bat', bowlingStyle: 'None', rating: 816, matchesPlayed: 70, careerRuns: 2195, careerWickets: 0, battingAvg: 355, strikeRate: 1510, economy: 0, basePriceLakhs: 150 },
  { id: 'p-manav-kapoor', name: 'Manav Kapoor', shortName: 'M. Kapoor', country: 'India', teamShort: 'BLR', role: 'All-Rounder', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm offbreak', rating: 754, matchesPlayed: 38, careerRuns: 710, careerWickets: 32, battingAvg: 254, strikeRate: 1295, economy: 752, basePriceLakhs: 50 },
  { id: 'p-tanmay-kulkarni', name: 'Tanmay Kulkarni', shortName: 'T. Kulkarni', country: 'India', teamShort: 'BLR', role: 'Batter', battingStyle: 'Left-hand bat', bowlingStyle: 'None', rating: 769, matchesPlayed: 48, careerRuns: 1320, careerWickets: 0, battingAvg: 312, strikeRate: 1405, economy: 0, basePriceLakhs: 75 },
  { id: 'p-ravindra-jade', name: 'Ravindra Jadeja-X', shortName: 'R. Jadeja-X', country: 'India', teamShort: 'CSK', role: 'All-Rounder', battingStyle: 'Left-hand bat', bowlingStyle: 'Left-arm orthodox spin', rating: 868, matchesPlayed: 146, careerRuns: 2940, careerWickets: 156, battingAvg: 348, strikeRate: 1384, economy: 692, basePriceLakhs: 200 },
  { id: 'p-kuldeep-sain', name: 'Kuldeep Sain', shortName: 'K. Sain', country: 'India', teamShort: 'DEL', role: 'Bowler', battingStyle: 'Left-hand bat', bowlingStyle: 'Left-arm wrist spin', rating: 834, matchesPlayed: 78, careerRuns: 192, careerWickets: 112, battingAvg: 118, strikeRate: 960, economy: 688, basePriceLakhs: 150 },
  { id: 'p-axar-solanki', name: 'Axar Solanki', shortName: 'A. Solanki', country: 'India', teamShort: 'DEL', role: 'All-Rounder', battingStyle: 'Left-hand bat', bowlingStyle: 'Left-arm orthodox spin', rating: 822, matchesPlayed: 92, careerRuns: 1620, careerWickets: 96, battingAvg: 294, strikeRate: 1348, economy: 705, basePriceLakhs: 150 },
  { id: 'p-tarun-bhatia', name: 'Tarun Bhatia', shortName: 'T. Bhatia', country: 'India', teamShort: 'INDG', role: 'Bowler', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm legbreak', rating: 774, matchesPlayed: 49, careerRuns: 160, careerWickets: 63, battingAvg: 120, strikeRate: 1020, economy: 745, basePriceLakhs: 75 },
  { id: 'p-rahul-sethi', name: 'Rahul Sethi', shortName: 'R. Sethi', country: 'India', teamShort: 'INDG', role: 'Batter', battingStyle: 'Right-hand bat', bowlingStyle: 'None', rating: 794, matchesPlayed: 66, careerRuns: 2210, careerWickets: 0, battingAvg: 378, strikeRate: 1320, economy: 0, basePriceLakhs: 100 },
  { id: 'p-sanjay-mehta', name: 'Sanjay Mehta', shortName: 'S. Mehta', country: 'India', teamShort: 'INDG', role: 'Wicketkeeper', battingStyle: 'Right-hand bat', bowlingStyle: 'None', rating: 752, matchesPlayed: 35, careerRuns: 890, careerWickets: 0, battingAvg: 288, strikeRate: 1368, economy: 0, basePriceLakhs: 50 },
  { id: 'p-aditya-nene', name: 'Aditya Nene', shortName: 'A. Nene', country: 'India', teamShort: 'CSK', role: 'Bowler', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm fast', rating: 766, matchesPlayed: 41, careerRuns: 112, careerWickets: 54, battingAvg: 104, strikeRate: 940, economy: 782, basePriceLakhs: 75 },

  // ---- Global Stars (AUS / ENG / SA / NZ / PAK / WI / SL / AFG / BAN) ----
  { id: 'p-zoyaib-khan', name: 'Zoyaib Khan', shortName: 'Z. Khan', country: 'Afghanistan', teamShort: 'BLR', role: 'Bowler', battingStyle: 'Right-hand bat', bowlingStyle: 'Legbreak googly', rating: 876, matchesPlayed: 104, careerRuns: 462, careerWickets: 149, battingAvg: 168, strikeRate: 1310, economy: 642, basePriceLakhs: 200 },
  { id: 'p-ethan-marsh', name: 'Ethan Marsh', shortName: 'E. Marsh', country: 'Australia', teamShort: 'AUS', role: 'All-Rounder', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm fast-medium', rating: 866, matchesPlayed: 95, careerRuns: 2480, careerWickets: 74, battingAvg: 364, strikeRate: 1482, economy: 762, basePriceLakhs: 200 },
  { id: 'p-mitchell-cole', name: 'Mitchell Cole', shortName: 'M. Cole', country: 'Australia', teamShort: 'AUS', role: 'Bowler', battingStyle: 'Left-hand bat', bowlingStyle: 'Left-arm fast', rating: 858, matchesPlayed: 89, careerRuns: 380, careerWickets: 138, battingAvg: 142, strikeRate: 1120, economy: 728, basePriceLakhs: 200 },
  { id: 'p-pat-hayes', name: 'Pat Hayes', shortName: 'P. Hayes', country: 'Australia', teamShort: 'AUS', role: 'Bowler', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm fast', rating: 872, matchesPlayed: 102, careerRuns: 520, careerWickets: 146, battingAvg: 162, strikeRate: 1185, economy: 718, basePriceLakhs: 200 },
  { id: 'p-cameron-blake', name: 'Cameron Blake', shortName: 'C. Blake', country: 'Australia', teamShort: 'AUS', role: 'All-Rounder', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm fast-medium', rating: 824, matchesPlayed: 54, careerRuns: 1390, careerWickets: 48, battingAvg: 332, strikeRate: 1465, economy: 808, basePriceLakhs: 150 },
  { id: 'p-glenn-turner-x', name: 'Glenn Turner-X', shortName: 'G. Turner-X', country: 'Australia', teamShort: 'AUS', role: 'All-Rounder', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm offbreak spin', rating: 844, matchesPlayed: 118, careerRuns: 3120, careerWickets: 66, battingAvg: 318, strikeRate: 1590, economy: 745, basePriceLakhs: 200 },
  { id: 'p-josh-alvarez', name: 'Josh Alvarez', shortName: 'J. Alvarez', country: 'Australia', teamShort: 'AUS', role: 'Bowler', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm fast', rating: 814, matchesPlayed: 67, careerRuns: 140, careerWickets: 96, battingAvg: 108, strikeRate: 920, economy: 712, basePriceLakhs: 150 },
  { id: 'p-liam-hartley', name: 'Liam Hartley', shortName: 'L. Hartley', country: 'England', teamShort: 'ENG', role: 'Wicketkeeper', battingStyle: 'Right-hand bat', bowlingStyle: 'None', rating: 874, matchesPlayed: 119, careerRuns: 3890, careerWickets: 0, battingAvg: 405, strikeRate: 1518, economy: 0, basePriceLakhs: 200 },
  { id: 'p-harry-brooks', name: 'Harry Brooks', shortName: 'H. Brooks', country: 'England', teamShort: 'ENG', role: 'Batter', battingStyle: 'Right-hand bat', bowlingStyle: 'None', rating: 842, matchesPlayed: 64, careerRuns: 2010, careerWickets: 0, battingAvg: 416, strikeRate: 1564, economy: 0, basePriceLakhs: 150 },
  { id: 'p-ben-whitaker', name: 'Ben Whitaker', shortName: 'B. Whitaker', country: 'England', teamShort: 'ENG', role: 'All-Rounder', battingStyle: 'Left-hand bat', bowlingStyle: 'Right-arm fast-medium', rating: 856, matchesPlayed: 96, careerRuns: 2340, careerWickets: 78, battingAvg: 342, strikeRate: 1410, economy: 778, basePriceLakhs: 200 },
  { id: 'p-tom-fletcher', name: 'Tom Fletcher', shortName: 'T. Fletcher', country: 'England', teamShort: 'ENG', role: 'Bowler', battingStyle: 'Right-hand bat', bowlingStyle: 'Legbreak spin', rating: 808, matchesPlayed: 71, careerRuns: 280, careerWickets: 98, battingAvg: 134, strikeRate: 1090, economy: 724, basePriceLakhs: 100 },
  { id: 'p-kagiso-mokoena', name: 'Kagiso Mokoena', shortName: 'K. Mokoena', country: 'South Africa', teamShort: 'SA', role: 'Bowler', battingStyle: 'Left-hand bat', bowlingStyle: 'Right-arm fast', rating: 860, matchesPlayed: 99, careerRuns: 340, careerWickets: 142, battingAvg: 126, strikeRate: 1090, economy: 744, basePriceLakhs: 200 },
  { id: 'p-quinton-boucher', name: 'Quinton Boucher', shortName: 'Q. Boucher', country: 'South Africa', teamShort: 'SA', role: 'Wicketkeeper', battingStyle: 'Left-hand bat', bowlingStyle: 'None', rating: 836, matchesPlayed: 106, careerRuns: 3290, careerWickets: 0, battingAvg: 368, strikeRate: 1445, economy: 0, basePriceLakhs: 150 },
  { id: 'p-david-miller-x', name: 'David Miller-X', shortName: 'D. Miller-X', country: 'South Africa', teamShort: 'SA', role: 'Batter', battingStyle: 'Left-hand bat', bowlingStyle: 'None', rating: 832, matchesPlayed: 124, careerRuns: 3410, careerWickets: 0, battingAvg: 374, strikeRate: 1492, economy: 0, basePriceLakhs: 150 },
  { id: 'p-tristan-stokes', name: 'Tristan Stokes', shortName: 'T. Stokes', country: 'South Africa', teamShort: 'SA', role: 'Batter', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm offbreak', rating: 815, matchesPlayed: 52, careerRuns: 1480, careerWickets: 14, battingAvg: 358, strikeRate: 1585, economy: 790, basePriceLakhs: 150 },
  { id: 'p-marcus-reed', name: 'Marcus Reed', shortName: 'M. Reed', country: 'South Africa', teamShort: 'SA', role: 'All-Rounder', battingStyle: 'Right-hand bat', bowlingStyle: 'Left-arm fast', rating: 810, matchesPlayed: 58, careerRuns: 1120, careerWickets: 62, battingAvg: 278, strikeRate: 1435, economy: 794, basePriceLakhs: 150 },
  { id: 'p-kane-henderson', name: 'Kane Henderson', shortName: 'K. Henderson', country: 'New Zealand', teamShort: 'NZ', role: 'Batter', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm offbreak', rating: 852, matchesPlayed: 108, careerRuns: 3920, careerWickets: 18, battingAvg: 442, strikeRate: 1295, economy: 760, basePriceLakhs: 200 },
  { id: 'p-trent-walker', name: 'Trent Walker', shortName: 'T. Walker', country: 'New Zealand', teamShort: 'NZ', role: 'Bowler', battingStyle: 'Right-hand bat', bowlingStyle: 'Left-arm fast', rating: 864, matchesPlayed: 105, careerRuns: 290, careerWickets: 144, battingAvg: 118, strikeRate: 1010, economy: 722, basePriceLakhs: 200 },
  { id: 'p-shaheen-afridi-x', name: 'Shaheen Afridi-X', shortName: 'S. Afridi-X', country: 'Pakistan', teamShort: 'PAK', role: 'Bowler', battingStyle: 'Left-hand bat', bowlingStyle: 'Left-arm fast', rating: 865, matchesPlayed: 84, careerRuns: 260, careerWickets: 128, battingAvg: 122, strikeRate: 1140, economy: 732, basePriceLakhs: 200 },
  { id: 'p-fawad-malik', name: 'Fawad Malik', shortName: 'F. Malik', country: 'Pakistan', teamShort: 'PAK', role: 'Batter', battingStyle: 'Right-hand bat', bowlingStyle: 'None', rating: 848, matchesPlayed: 110, careerRuns: 3840, careerWickets: 0, battingAvg: 428, strikeRate: 1340, economy: 0, basePriceLakhs: 150 },
  { id: 'p-hasan-farooq', name: 'Hasan Farooq', shortName: 'H. Farooq', country: 'Pakistan', teamShort: 'PAK', role: 'All-Rounder', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm legbreak spin', rating: 804, matchesPlayed: 78, careerRuns: 1120, careerWickets: 86, battingAvg: 244, strikeRate: 1392, economy: 738, basePriceLakhs: 100 },
  { id: 'p-nicholas-ray', name: 'Nicholas Ray', shortName: 'N. Ray', country: 'West Indies', teamShort: 'WI', role: 'Wicketkeeper', battingStyle: 'Left-hand bat', bowlingStyle: 'None', rating: 846, matchesPlayed: 94, careerRuns: 2890, careerWickets: 0, battingAvg: 344, strikeRate: 1625, economy: 0, basePriceLakhs: 200 },
  { id: 'p-andre-carter', name: 'Andre Carter', shortName: 'A. Carter', country: 'West Indies', teamShort: 'WI', role: 'All-Rounder', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm fast', rating: 854, matchesPlayed: 116, careerRuns: 2760, careerWickets: 114, battingAvg: 298, strikeRate: 1712, economy: 834, basePriceLakhs: 200 },
  { id: 'p-shane-pollard', name: 'Shane Pollard', shortName: 'S. Pollard', country: 'West Indies', teamShort: 'WI', role: 'All-Rounder', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm medium', rating: 818, matchesPlayed: 132, careerRuns: 3240, careerWickets: 78, battingAvg: 312, strikeRate: 1528, economy: 818, basePriceLakhs: 150 },
  { id: 'p-wanindu-fernando', name: 'Wanindu Fernando', shortName: 'W. Fernando', country: 'Sri Lanka', teamShort: 'SL', role: 'All-Rounder', battingStyle: 'Right-hand bat', bowlingStyle: 'Legbreak googly spin', rating: 845, matchesPlayed: 82, careerRuns: 1180, careerWickets: 122, battingAvg: 224, strikeRate: 1388, economy: 682, basePriceLakhs: 150 },
  { id: 'p-dinesh-perera', name: 'Dinesh Perera', shortName: 'D. Perera', country: 'Sri Lanka', teamShort: 'SL', role: 'Wicketkeeper', battingStyle: 'Right-hand bat', bowlingStyle: 'None', rating: 788, matchesPlayed: 66, careerRuns: 1840, careerWickets: 0, battingAvg: 324, strikeRate: 1345, economy: 0, basePriceLakhs: 100 },
  { id: 'p-kusal-silva', name: 'Kusal Silva', shortName: 'K. Silva', country: 'Sri Lanka', teamShort: 'SL', role: 'Batter', battingStyle: 'Left-hand bat', bowlingStyle: 'None', rating: 796, matchesPlayed: 74, careerRuns: 2320, careerWickets: 0, battingAvg: 342, strikeRate: 1440, economy: 0, basePriceLakhs: 100 },
  { id: 'p-shakib-hasan-x', name: 'Shakib Hasan-X', shortName: 'S. Hasan-X', country: 'Bangladesh', teamShort: 'BAN', role: 'All-Rounder', battingStyle: 'Left-hand bat', bowlingStyle: 'Left-arm orthodox spin', rating: 838, matchesPlayed: 138, careerRuns: 2920, careerWickets: 154, battingAvg: 298, strikeRate: 1285, economy: 686, basePriceLakhs: 150 },
];

const AUCTION_ROOM_CONFIGS = [
  {
    id: 'premier-2026',
    title: 'Krikbuzz Premier Mega Auction 2026',
    purseTotalLakhs: 10000, // ₹100.00 Cr
    minIncrementLakhs: 25,
    teams: [
      { name: 'Mumbai Mavericks', shortName: 'MUM', color: '#3B82F6', purseTotalLakhs: 10000 },
      { name: 'Bengaluru Strikers', shortName: 'BLR', color: '#F5D565', purseTotalLakhs: 10000 },
      { name: 'Indigo Royals', shortName: 'INDG', color: '#A78BFA', purseTotalLakhs: 10000 },
      { name: 'Crimson Falcons', shortName: 'CRM', color: '#F43F5E', purseTotalLakhs: 10000 },
      { name: 'Chennai Super Knights', shortName: 'CSK', color: '#EAB308', purseTotalLakhs: 10000 },
      { name: 'Delhi Capitals X', shortName: 'DEL', color: '#06B6D4', purseTotalLakhs: 10000 },
    ],
    playerFilter: () => true,
  },
  {
    id: 'world-t20-draft',
    title: 'Global T20 Champions Draft 2026',
    purseTotalLakhs: 8000, // ₹80.00 Cr
    minIncrementLakhs: 25,
    teams: [
      { name: 'Melbourne Stars X', shortName: 'MEL', color: '#10B981', purseTotalLakhs: 8000 },
      { name: 'Sydney Sixers X', shortName: 'SYD', color: '#EC4899', purseTotalLakhs: 8000 },
      { name: 'London Invincibles', shortName: 'LON', color: '#3B82F6', purseTotalLakhs: 8000 },
      { name: 'Joburg Kings', shortName: 'JBG', color: '#F5D565', purseTotalLakhs: 8000 },
    ],
    playerFilter: (p: (typeof SEED_PLAYERS_CATALOG)[number]) => p.rating >= 800,
  },
  {
    id: 'legends-classic',
    title: 'Marquee All-Stars Mini Auction',
    purseTotalLakhs: 6000, // ₹60.00 Cr
    minIncrementLakhs: 25,
    teams: [
      { name: 'Indigo Titans', shortName: 'INT', color: '#8B5CF6', purseTotalLakhs: 6000 },
      { name: 'Saffron Warriors', shortName: 'SFW', color: '#F59E0B', purseTotalLakhs: 6000 },
      { name: 'Emerald XI', shortName: 'EMR', color: '#10B981', purseTotalLakhs: 6000 },
      { name: 'Crimson Blazers', shortName: 'CRB', color: '#E11D48', purseTotalLakhs: 6000 },
    ],
    playerFilter: (p: (typeof SEED_PLAYERS_CATALOG)[number]) => p.rating >= 840,
  },
];

let auctionSeeded = false;

export async function ensurePlayersAndAuctionSeeded(): Promise<void> {
  if (auctionSeeded) return;

  // Seed expanded 44+ player catalog idempotently
  for (const p of SEED_PLAYERS_CATALOG) {
    await db
      .insert(players)
      .values({
        id: p.id,
        name: p.name,
        shortName: p.shortName,
        country: p.country,
        teamShort: p.teamShort,
        role: p.role,
        battingStyle: p.battingStyle,
        bowlingStyle: p.bowlingStyle,
        rating: p.rating,
        matchesPlayed: p.matchesPlayed,
        careerRuns: p.careerRuns,
        careerWickets: p.careerWickets,
        battingAvg: p.battingAvg,
        strikeRate: p.strikeRate,
        economy: p.economy,
      })
      .onConflictDoNothing();
  }

  for (const cfg of AUCTION_ROOM_CONFIGS) {
    const [existingRoom] = await db
      .select()
      .from(auctionRooms)
      .where(eq(auctionRooms.id, cfg.id))
      .limit(1);

    if (!existingRoom) {
      await db.insert(auctionRooms).values({
        id: cfg.id,
        title: cfg.title,
        status: 'live',
        currentBidLakhs: 0,
        minIncrementLakhs: cfg.minIncrementLakhs,
        timerEndsAt: null,
      });

      await db.insert(auctionTeams).values(
        cfg.teams.map((t) => ({
          roomId: cfg.id,
          name: t.name,
          shortName: t.shortName,
          color: t.color,
          purseTotalLakhs: t.purseTotalLakhs,
          purseRemainingLakhs: t.purseTotalLakhs,
          maxSquadSize: 15,
        })),
      );

      // Sort pool so Marquee stars come first!
      const pool = SEED_PLAYERS_CATALOG.filter(cfg.playerFilter).sort((a, b) => b.rating - a.rating);
      const inserted = await db
        .insert(auctionPlayers)
        .values(
          pool.map((p, idx) => ({
            roomId: cfg.id,
            playerRefId: p.id,
            name: p.name,
            country: p.country,
            role: p.role,
            categorySet: classifyAuctionSet(p),
            bowlingStyle: p.bowlingStyle,
            basePriceLakhs: p.basePriceLakhs,
            rating: p.rating,
            battingAvg: p.battingAvg,
            strikeRate: p.strikeRate,
            economy: p.economy,
            wickets: p.careerWickets,
            matchesPlayed: p.matchesPlayed,
            status: idx === 0 ? 'live' : 'upcoming',
            lotOrder: idx + 1,
          })),
        )
        .returning();

      const first = inserted.find((p) => p.lotOrder === 1);
      if (first) {
        await db
          .update(auctionRooms)
          .set({
            currentPlayerId: first.id,
            currentBidLakhs: first.basePriceLakhs,
            currentBidderTeamId: null,
            timerEndsAt: null,
          })
          .where(eq(auctionRooms.id, cfg.id));
      }
    } else if (cfg.id === DEFAULT_AUCTION_ROOM_ID) {
      // Ensure extra 2 teams (CSK, DEL) exist in existing premier-2026 room too
      const existingTeams = await db
        .select({ shortName: auctionTeams.shortName })
        .from(auctionTeams)
        .where(eq(auctionTeams.roomId, cfg.id));
      const existingShorts = new Set(existingTeams.map((t) => t.shortName));
      for (const t of cfg.teams) {
        if (!existingShorts.has(t.shortName)) {
          await db.insert(auctionTeams).values({
            roomId: cfg.id,
            name: t.name,
            shortName: t.shortName,
            color: t.color,
            purseTotalLakhs: t.purseTotalLakhs,
            purseRemainingLakhs: t.purseTotalLakhs,
            maxSquadSize: 15,
          });
        }
      }

      // Backfill newly added players into premier-2026 auction pool without disturbing live lots
      const existingPool = await db
        .select({ playerRefId: auctionPlayers.playerRefId, lotOrder: auctionPlayers.lotOrder })
        .from(auctionPlayers)
        .where(eq(auctionPlayers.roomId, cfg.id));
      const refSet = new Set(existingPool.map((e) => e.playerRefId).filter(Boolean));
      let maxOrder = existingPool.reduce((m, e) => Math.max(m, e.lotOrder), 0);

      for (const p of SEED_PLAYERS_CATALOG) {
        if (!refSet.has(p.id)) {
          maxOrder += 1;
          await db.insert(auctionPlayers).values({
            roomId: cfg.id,
            playerRefId: p.id,
            name: p.name,
            country: p.country,
            role: p.role,
            categorySet: classifyAuctionSet(p),
            bowlingStyle: p.bowlingStyle,
            basePriceLakhs: p.basePriceLakhs,
            rating: p.rating,
            battingAvg: p.battingAvg,
            strikeRate: p.strikeRate,
            economy: p.economy,
            wickets: p.careerWickets,
            matchesPlayed: p.matchesPlayed,
            status: 'upcoming',
            lotOrder: maxOrder,
          });
        }
      }
    }
  }

  // Keep auction_players role, bowlingStyle, and categorySet strictly aligned with players catalog
  for (const p of SEED_PLAYERS_CATALOG) {
    await db
      .update(auctionPlayers)
      .set({
        role: p.role,
        bowlingStyle: p.bowlingStyle,
        categorySet: classifyAuctionSet(p),
      })
      .where(eq(auctionPlayers.playerRefId, p.id));
  }

  auctionSeeded = true;
}

export async function listPlayerCatalog(): Promise<PlayerCatalogItem[]> {
  await ensurePlayersAndAuctionSeeded();
  const rows = await db.select().from(players).orderBy(desc(players.rating));
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    shortName: r.shortName,
    country: r.country,
    teamShort: r.teamShort,
    role: r.role,
    battingStyle: r.battingStyle,
    bowlingStyle: r.bowlingStyle,
    rating: r.rating,
    matchesPlayed: r.matchesPlayed,
    careerRuns: r.careerRuns,
    careerWickets: r.careerWickets,
    battingAvg: Number((r.battingAvg / 10).toFixed(1)),
    strikeRate: Number((r.strikeRate / 10).toFixed(1)),
    economy: Number((r.economy / 100).toFixed(2)),
  }));
}

export async function listAuctionRooms(): Promise<AuctionRoomSummary[]> {
  await ensurePlayersAndAuctionSeeded();
  const [rooms, allTeams, allPlayers] = await Promise.all([
    db.select().from(auctionRooms).orderBy(asc(auctionRooms.createdAt)),
    db.select({ roomId: auctionTeams.roomId }).from(auctionTeams),
    db.select({ roomId: auctionPlayers.roomId, status: auctionPlayers.status }).from(auctionPlayers),
  ]);

  return rooms.map((r) => {
    const rPlayers = allPlayers.filter((p) => p.roomId === r.id);
    return {
      id: r.id,
      title: r.title,
      status: r.status as AuctionRoomSummary['status'],
      teamCount: allTeams.filter((t) => t.roomId === r.id).length,
      soldCount: rPlayers.filter((p) => p.status === 'sold').length,
      totalPlayers: rPlayers.length,
    };
  });
}

export async function getAuctionRoomState(roomId = DEFAULT_AUCTION_ROOM_ID): Promise<AuctionRoomState | null> {
  await ensurePlayersAndAuctionSeeded();

  const [room] = await db
    .select()
    .from(auctionRooms)
    .where(eq(auctionRooms.id, roomId))
    .limit(1);
  if (!room) return null;

  const [teamRows, playerRows, bidRows] = await Promise.all([
    db.select().from(auctionTeams).where(eq(auctionTeams.roomId, roomId)).orderBy(asc(auctionTeams.id)),
    db.select().from(auctionPlayers).where(eq(auctionPlayers.roomId, roomId)).orderBy(asc(auctionPlayers.lotOrder), asc(auctionPlayers.id)),
    db.select().from(auctionBids).where(eq(auctionBids.roomId, roomId)).orderBy(desc(auctionBids.id)).limit(60),
  ]);

  const teamMap = new Map(teamRows.map((t) => [t.id, t]));
  const squadCounts = new Map<number, number>();
  for (const p of playerRows) {
    if (p.status === 'sold' && p.soldToTeamId) {
      squadCounts.set(p.soldToTeamId, (squadCounts.get(p.soldToTeamId) ?? 0) + 1);
    }
  }

  const teams: AuctionTeamState[] = teamRows.map((t) => ({
    id: t.id,
    roomId: t.roomId,
    name: t.name,
    shortName: t.shortName,
    color: t.color,
    purseTotalLakhs: t.purseTotalLakhs,
    purseRemainingLakhs: t.purseRemainingLakhs,
    maxSquadSize: t.maxSquadSize,
    ownerUserId: t.ownerUserId,
    ownerName: t.ownerName,
    squadCount: squadCounts.get(t.id) ?? 0,
  }));

  const mappedPlayers: AuctionPlayerState[] = playerRows.map((p) => ({
    id: p.id,
    roomId: p.roomId,
    playerRefId: p.playerRefId,
    name: p.name,
    country: p.country,
    role: p.role,
    categorySet: p.categorySet || classifyAuctionSet({ rating: p.rating, role: p.role, bowlingStyle: p.bowlingStyle }),
    bowlingStyle: p.bowlingStyle || 'Right-arm medium',
    basePriceLakhs: p.basePriceLakhs,
    rating: p.rating,
    battingAvg: Number((p.battingAvg / 10).toFixed(1)),
    strikeRate: Number((p.strikeRate / 10).toFixed(1)),
    economy: Number((p.economy / 100).toFixed(2)),
    wickets: p.wickets,
    matchesPlayed: p.matchesPlayed,
    status: p.status as AuctionPlayerState['status'],
    soldPriceLakhs: p.soldPriceLakhs,
    soldToTeamId: p.soldToTeamId,
    soldToTeamShort: p.soldToTeamId ? teamMap.get(p.soldToTeamId)?.shortName ?? null : null,
    lotOrder: p.lotOrder,
  }));

  const recentBids: AuctionBidState[] = bidRows.map((b) => {
    const team = teamMap.get(b.teamId);
    return {
      id: b.id,
      roomId: b.roomId,
      playerId: b.playerId,
      teamId: b.teamId,
      teamShort: team?.shortName ?? 'TEAM',
      teamColor: team?.color ?? '#F5D565',
      userId: b.userId,
      bidderName: b.bidderName,
      amountLakhs: b.amountLakhs,
      createdAt: b.createdAt.toISOString(),
    };
  });

  const dynamicIncrement = getAuctionIncrement(room.currentBidLakhs);

  return {
    id: room.id,
    title: room.title,
    status: room.status as AuctionRoomState['status'],
    currentPlayerId: room.currentPlayerId,
    currentBidLakhs: room.currentBidLakhs,
    currentBidderTeamId: room.currentBidderTeamId,
    minIncrementLakhs: dynamicIncrement,
    timerEndsAt:
      room.status === 'live' && !room.currentBidderTeamId
        ? null
        : room.timerEndsAt
          ? room.timerEndsAt.toISOString()
          : null,
    teams,
    players: mappedPlayers,
    recentBids,
  };
}

function publishAuction(
  roomId: string,
  state: AuctionRoomState,
  hammer?: { outcome: 'sold' | 'unsold'; playerName: string; teamShort?: string; priceLakhs?: number },
) {
  broadcastBus.publish(`auction:${roomId}`, {
    type: hammer ? 'auction_hammer' : 'auction_update',
    matchId: `auction:${roomId}`,
    occurredAt: new Date().toISOString(),
    auction: state,
    hammer: hammer ?? null,
  });
}

export async function claimAuctionTeam(
  roomId: string,
  teamId: number,
  user: { id: number; name: string; role: string },
): Promise<AuctionRoomState> {
  await db.transaction(async (tx) => {
    const [team] = await tx
      .select()
      .from(auctionTeams)
      .where(and(eq(auctionTeams.id, teamId), eq(auctionTeams.roomId, roomId)))
      .limit(1);
    if (!team) {
      throw Object.assign(new Error('Franchise team not found.'), { status: 404 });
    }
    if (team.ownerUserId && team.ownerUserId !== user.id && user.role !== 'admin') {
      throw Object.assign(new Error(`${team.name} is already owned by ${team.ownerName ?? 'another member'}.`), { status: 409 });
    }
    await tx
      .update(auctionTeams)
      .set({ ownerUserId: null, ownerName: null })
      .where(and(eq(auctionTeams.roomId, roomId), eq(auctionTeams.ownerUserId, user.id)));

    await tx
      .update(auctionTeams)
      .set({ ownerUserId: user.id, ownerName: user.name })
      .where(eq(auctionTeams.id, teamId));
  });

  const next = await getAuctionRoomState(roomId);
  if (!next) throw new Error('Auction room missing');
  publishAuction(roomId, next);
  return next;
}

export async function placeAuctionBid(
  roomId: string,
  teamId: number,
  user: { id: number; name: string; role: string },
  requestedIncrementLakhs?: number,
  allowRivalBot = false,
): Promise<AuctionRoomState> {
  await db.transaction(async (tx) => {
    const [room] = await tx.select().from(auctionRooms).where(eq(auctionRooms.id, roomId)).limit(1);
    if (!room) throw Object.assign(new Error('Auction room not found.'), { status: 404 });
    if (room.status !== 'live' || !room.currentPlayerId) {
      throw Object.assign(new Error('No active lot is open for bidding right now.'), { status: 409 });
    }

    const [team] = await tx
      .select()
      .from(auctionTeams)
      .where(and(eq(auctionTeams.id, teamId), eq(auctionTeams.roomId, roomId)))
      .limit(1);
    if (!team) throw Object.assign(new Error('Team not found.'), { status: 404 });

    if (!allowRivalBot && team.ownerUserId && team.ownerUserId !== user.id && user.role !== 'admin') {
      throw Object.assign(new Error(`Only ${team.ownerName ?? 'the franchise owner'} can bid for ${team.shortName}.`), { status: 403 });
    }

    // Bug fix: prevent self-outbidding
    if (room.currentBidderTeamId === team.id) {
      throw Object.assign(new Error(`${team.shortName} already holds the highest bid!`), { status: 409 });
    }

    const [lot] = await tx
      .select()
      .from(auctionPlayers)
      .where(eq(auctionPlayers.id, room.currentPlayerId))
      .limit(1);
    if (!lot || lot.status !== 'live') {
      throw Object.assign(new Error('Active player lot is no longer live.'), { status: 409 });
    }

    const soldForTeam = await tx
      .select({ id: auctionPlayers.id })
      .from(auctionPlayers)
      .where(and(eq(auctionPlayers.soldToTeamId, team.id), eq(auctionPlayers.status, 'sold')));
    if (soldForTeam.length >= team.maxSquadSize) {
      throw Object.assign(new Error(`${team.shortName} has reached its maximum squad size (${team.maxSquadSize}).`), { status: 409 });
    }

    const baseInc = getAuctionIncrement(room.currentBidLakhs);
    const inc =
      requestedIncrementLakhs && requestedIncrementLakhs >= baseInc
        ? Math.min(requestedIncrementLakhs, 500)
        : baseInc;

    const nextAmount =
      room.currentBidderTeamId === null
        ? Math.max(lot.basePriceLakhs, room.currentBidLakhs)
        : room.currentBidLakhs + inc;

    if (nextAmount > team.purseRemainingLakhs) {
      throw Object.assign(
        new Error(`${team.shortName} has insufficient purse (₹${(team.purseRemainingLakhs / 100).toFixed(2)} Cr left).`),
        { status: 409 },
      );
    }

    if (!allowRivalBot && !team.ownerUserId) {
      await tx
        .update(auctionTeams)
        .set({ ownerUserId: user.id, ownerName: user.name })
        .where(eq(auctionTeams.id, team.id));
    }

    await tx.insert(auctionBids).values({
      roomId,
      playerId: lot.id,
      teamId: team.id,
      userId: allowRivalBot ? null : user.id,
      bidderName: allowRivalBot ? `${team.shortName} Desk (Sim)` : user.name,
      amountLakhs: nextAmount,
    });

    await tx
      .update(auctionRooms)
      .set({
        currentBidLakhs: nextAmount,
        currentBidderTeamId: team.id,
        minIncrementLakhs: getAuctionIncrement(nextAmount),
        timerEndsAt: new Date(Date.now() + 28_000),
        updatedAt: new Date(),
      })
      .where(eq(auctionRooms.id, roomId));
  });

  const next = await getAuctionRoomState(roomId);
  if (!next) throw new Error('Auction room missing');
  publishAuction(roomId, next);
  return next;
}

export async function runAuctionHammerAction(
  roomId: string,
  action: 'sell' | 'unsold' | 'next' | 'pause' | 'resume' | 'reset' | 'reauction_unsold' | 'rival_bid',
  actor: { id: number; name: string; role: string },
): Promise<AuctionRoomState> {
  if (action === 'rival_bid') {
    const current = await getAuctionRoomState(roomId);
    if (!current || !current.currentPlayerId || current.status !== 'live') {
      throw Object.assign(new Error('No live player lot active.'), { status: 409 });
    }
    const baseInc = getAuctionIncrement(current.currentBidLakhs);
    const nextPrice = current.currentBidderTeamId === null ? current.currentBidLakhs : current.currentBidLakhs + baseInc;
    const eligible = current.teams.filter(
      (t) =>
        t.id !== current.currentBidderTeamId &&
        t.squadCount < t.maxSquadSize &&
        t.purseRemainingLakhs >= nextPrice,
    );
    if (eligible.length === 0) {
      throw Object.assign(new Error('No rival franchise can afford the next bid.'), { status: 409 });
    }
    // Prefer teams with highest remaining purse for realistic bidding battles
    eligible.sort((a, b) => b.purseRemainingLakhs - a.purseRemainingLakhs);
    const chosen = eligible[Math.floor(Math.random() * Math.min(3, eligible.length))];
    return placeAuctionBid(roomId, chosen.id, actor, baseInc, true);
  }

  let hammerInfo:
    | { outcome: 'sold' | 'unsold'; playerName: string; teamShort?: string; priceLakhs?: number }
    | undefined;

  await db.transaction(async (tx) => {
    const [room] = await tx.select().from(auctionRooms).where(eq(auctionRooms.id, roomId)).limit(1);
    if (!room) throw Object.assign(new Error('Auction room not found.'), { status: 404 });

    if (action === 'pause') {
      await tx.update(auctionRooms).set({ status: 'paused', updatedAt: new Date() }).where(eq(auctionRooms.id, roomId));
      return;
    }
    if (action === 'resume') {
      await tx
        .update(auctionRooms)
        .set({ status: 'live', timerEndsAt: new Date(Date.now() + 28_000), updatedAt: new Date() })
        .where(eq(auctionRooms.id, roomId));
      return;
    }

    if (action === 'reset') {
      await tx.delete(auctionBids).where(eq(auctionBids.roomId, roomId));
      // Bug fix: restore EACH team to its own purseTotalLakhs (not hardcoded 10000!)
      const roomTeams = await tx.select().from(auctionTeams).where(eq(auctionTeams.roomId, roomId));
      for (const tm of roomTeams) {
        await tx
          .update(auctionTeams)
          .set({ purseRemainingLakhs: tm.purseTotalLakhs })
          .where(eq(auctionTeams.id, tm.id));
      }
      const allLots = await tx
        .select()
        .from(auctionPlayers)
        .where(eq(auctionPlayers.roomId, roomId))
        .orderBy(asc(auctionPlayers.lotOrder), asc(auctionPlayers.id));
      for (let i = 0; i < allLots.length; i++) {
        await tx
          .update(auctionPlayers)
          .set({
            status: i === 0 ? 'live' : 'upcoming',
            soldPriceLakhs: null,
            soldToTeamId: null,
          })
          .where(eq(auctionPlayers.id, allLots[i].id));
      }
      const first = allLots[0];
      await tx
        .update(auctionRooms)
        .set({
          status: first ? 'live' : 'lobby',
          currentPlayerId: first?.id ?? null,
          currentBidLakhs: first?.basePriceLakhs ?? 0,
          currentBidderTeamId: null,
          minIncrementLakhs: getAuctionIncrement(first?.basePriceLakhs ?? 100),
          timerEndsAt: null,
          updatedAt: new Date(),
        })
        .where(eq(auctionRooms.id, roomId));
      return;
    }

    if (action === 'reauction_unsold') {
      const unsoldLots = await tx
        .select()
        .from(auctionPlayers)
        .where(and(eq(auctionPlayers.roomId, roomId), eq(auctionPlayers.status, 'unsold')))
        .orderBy(asc(auctionPlayers.lotOrder));
      if (unsoldLots.length === 0) {
        throw Object.assign(new Error('No unsold players available for accelerated round.'), { status: 409 });
      }
      for (const lot of unsoldLots) {
        await tx
          .update(auctionPlayers)
          .set({ status: 'upcoming' })
          .where(eq(auctionPlayers.id, lot.id));
      }
      if (!room.currentPlayerId || room.status === 'completed') {
        const first = unsoldLots[0];
        await tx.update(auctionPlayers).set({ status: 'live' }).where(eq(auctionPlayers.id, first.id));
        await tx
          .update(auctionRooms)
          .set({
            status: 'live',
            currentPlayerId: first.id,
            currentBidLakhs: first.basePriceLakhs,
            currentBidderTeamId: null,
            minIncrementLakhs: getAuctionIncrement(first.basePriceLakhs),
            timerEndsAt: null,
            updatedAt: new Date(),
          })
          .where(eq(auctionRooms.id, roomId));
      }
      return;
    }

    if ((action === 'sell' || action === 'unsold') && room.currentPlayerId) {
      const [lot] = await tx.select().from(auctionPlayers).where(eq(auctionPlayers.id, room.currentPlayerId)).limit(1);
      if (lot && lot.status === 'live') {
        if (action === 'sell' && room.currentBidderTeamId) {
          const [team] = await tx.select().from(auctionTeams).where(eq(auctionTeams.id, room.currentBidderTeamId)).limit(1);
          if (!team) throw Object.assign(new Error('Winning team missing.'), { status: 400 });
          if (room.currentBidLakhs > team.purseRemainingLakhs) {
            throw Object.assign(new Error(`${team.shortName} purse check failed for final sale.`), { status: 409 });
          }
          const soldCount = await tx
            .select({ id: auctionPlayers.id })
            .from(auctionPlayers)
            .where(and(eq(auctionPlayers.soldToTeamId, team.id), eq(auctionPlayers.status, 'sold')));
          if (soldCount.length >= team.maxSquadSize) {
            throw Object.assign(new Error(`${team.shortName} squad is already full.`), { status: 409 });
          }

          await tx
            .update(auctionTeams)
            .set({ purseRemainingLakhs: team.purseRemainingLakhs - room.currentBidLakhs })
            .where(eq(auctionTeams.id, team.id));
          await tx
            .update(auctionPlayers)
            .set({ status: 'sold', soldPriceLakhs: room.currentBidLakhs, soldToTeamId: team.id })
            .where(eq(auctionPlayers.id, lot.id));
          hammerInfo = {
            outcome: 'sold',
            playerName: lot.name,
            teamShort: team.shortName,
            priceLakhs: room.currentBidLakhs,
          };
        } else {
          await tx
            .update(auctionPlayers)
            .set({ status: 'unsold', soldPriceLakhs: null, soldToTeamId: null })
            .where(eq(auctionPlayers.id, lot.id));
          hammerInfo = { outcome: 'unsold', playerName: lot.name };
        }
      }
    }

    const upcoming = await tx
      .select()
      .from(auctionPlayers)
      .where(and(eq(auctionPlayers.roomId, roomId), eq(auctionPlayers.status, 'upcoming')))
      .orderBy(asc(auctionPlayers.lotOrder), asc(auctionPlayers.id))
      .limit(1);

    if (upcoming.length > 0) {
      const nextLot = upcoming[0];
      await tx.update(auctionPlayers).set({ status: 'live' }).where(eq(auctionPlayers.id, nextLot.id));
      await tx
        .update(auctionRooms)
        .set({
          status: 'live',
          currentPlayerId: nextLot.id,
          currentBidLakhs: nextLot.basePriceLakhs,
          currentBidderTeamId: null,
          minIncrementLakhs: getAuctionIncrement(nextLot.basePriceLakhs),
          timerEndsAt: null,
          updatedAt: new Date(),
        })
        .where(eq(auctionRooms.id, roomId));
    } else {
      await tx
        .update(auctionRooms)
        .set({
          status: 'completed',
          currentPlayerId: null,
          currentBidderTeamId: null,
          timerEndsAt: null,
          updatedAt: new Date(),
        })
        .where(eq(auctionRooms.id, roomId));
    }

    await tx.insert(auditLogs).values({
      actorId: String(actor.id),
      actorName: actor.name,
      action: `auction.${action}`,
      target: roomId,
      metadataJson: hammerInfo ?? {},
    });
  });

  const next = await getAuctionRoomState(roomId);
  if (!next) throw new Error('Auction room missing');
  publishAuction(roomId, next, hammerInfo);
  return next;
}

export async function addCustomAuctionPlayer(
  roomId: string,
  input: {
    name: string;
    country: string;
    role: string;
    basePriceLakhs: number;
    rating: number;
    bowlingStyle?: string;
  },
): Promise<AuctionRoomState> {
  const existing = await db
    .select({ lotOrder: auctionPlayers.lotOrder })
    .from(auctionPlayers)
    .where(eq(auctionPlayers.roomId, roomId))
    .orderBy(desc(auctionPlayers.lotOrder))
    .limit(1);
  const nextOrder = (existing[0]?.lotOrder ?? 0) + 1;
  const style = input.bowlingStyle ?? (input.role === 'Bowler' ? 'Right-arm fast' : 'None');

  await db.insert(auctionPlayers).values({
    roomId,
    name: input.name,
    country: input.country,
    role: input.role,
    categorySet: classifyAuctionSet({ rating: input.rating, role: input.role, bowlingStyle: style }),
    bowlingStyle: style,
    basePriceLakhs: input.basePriceLakhs,
    rating: input.rating,
    battingAvg: input.role === 'Bowler' ? 140 : 340,
    strikeRate: input.role === 'Bowler' ? 1050 : 1410,
    economy: input.role === 'Bowler' ? 720 : 810,
    wickets: input.role === 'Bowler' ? 68 : input.role === 'All-Rounder' ? 36 : 2,
    matchesPlayed: 45,
    status: 'upcoming',
    lotOrder: nextOrder,
  });

  const next = await getAuctionRoomState(roomId);
  if (!next) throw new Error('Auction room missing');
  publishAuction(roomId, next);
  return next;
}
