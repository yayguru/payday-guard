// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {PaydayGuard} from "../contracts/PaydayGuard.sol";
import {MockUSD} from "../contracts/MockUSD.sol";

contract PaydayGuardTest is Test {
    MockUSD internal token;
    PaydayGuard internal guard;

    address internal owner = address(this);
    address internal agent = makeAddr("agent");
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");
    address internal stranger = makeAddr("stranger");

    bytes32 internal inv1 = keccak256("inv-101");
    bytes32 internal inv2 = keccak256("inv-102");
    bytes32 internal inv3 = keccak256("inv-103");

    uint256 internal constant CAP = 50e6;
    uint256 internal constant MAX_PAY = 50e6;

    function setUp() public {
        token = new MockUSD();
        guard = new PaydayGuard(address(token), agent, CAP, MAX_PAY);
        token.mint(address(guard), 10_000e6);
        guard.setPayee(alice, true);
    }

    function testConstructorRejectsZero() public {
        vm.expectRevert(PaydayGuard.ZeroAddress.selector);
        new PaydayGuard(address(0), agent, CAP, MAX_PAY);
        vm.expectRevert(PaydayGuard.ZeroAddress.selector);
        new PaydayGuard(address(token), address(0), CAP, MAX_PAY);
    }

    function testHappyPathPaysAndIsIdempotent() public {
        vm.prank(agent);
        (uint256 day, uint256 spent) = guard.pay(alice, 12e6, inv1);
        assertEq(day, block.timestamp / 1 days);
        assertEq(spent, 12e6);
        assertEq(token.balanceOf(alice), 12e6);
        assertEq(guard.spentToday(), 12e6);
        assertTrue(guard.paid(inv1));

        vm.prank(agent);
        vm.expectRevert(PaydayGuard.AlreadyPaid.selector);
        guard.pay(alice, 12e6, inv1);
        assertEq(token.balanceOf(alice), 12e6);
    }

    function testBlocksUnknownPayee() public {
        vm.prank(agent);
        vm.expectRevert(PaydayGuard.PayeeNotAllowed.selector);
        guard.pay(bob, 10e6, inv1);
        assertEq(token.balanceOf(bob), 0);
    }

    function testBlocksZeroAndOverMax() public {
        vm.prank(agent);
        vm.expectRevert(PaydayGuard.AmountZero.selector);
        guard.pay(alice, 0, inv1);

        guard.setCaps(100e6, 20e6);
        vm.prank(agent);
        vm.expectRevert(PaydayGuard.ExceedsMaxPayment.selector);
        guard.pay(alice, 20e6 + 1, inv1);
    }

    function testBlocksDailyCap() public {
        vm.prank(agent);
        guard.pay(alice, 30e6, inv1);
        vm.prank(agent);
        vm.expectRevert(PaydayGuard.ExceedsDailyCap.selector);
        guard.pay(alice, 21e6, inv2);
        assertEq(guard.spentToday(), 30e6);

        // A new UTC day resets the cap.
        vm.warp(block.timestamp + 1 days);
        vm.prank(agent);
        (, uint256 spent) = guard.pay(alice, 21e6, inv2);
        assertEq(spent, 21e6);
        assertEq(token.balanceOf(alice), 51e6);
    }

    function testKillStopsPaymentsAndOnlyOwnerResumes() public {
        vm.prank(agent);
        guard.kill();
        assertTrue(guard.killed());

        vm.prank(agent);
        vm.expectRevert(PaydayGuard.IsKilled.selector);
        guard.pay(alice, 1e6, inv1);

        vm.prank(agent);
        vm.expectRevert(PaydayGuard.NotOwner.selector);
        guard.resume();

        guard.resume();
        vm.prank(agent);
        guard.pay(alice, 1e6, inv1);
        assertEq(token.balanceOf(alice), 1e6);
    }

    function testOwnerCanKillAndStrangerCannot() public {
        guard.kill();
        assertTrue(guard.killed());
        guard.resume();

        vm.prank(stranger);
        vm.expectRevert(PaydayGuard.NotAuthorized.selector);
        guard.kill();
    }

    function testOnlyAgentCanPay() public {
        vm.expectRevert(PaydayGuard.NotAuthorized.selector);
        guard.pay(alice, 1e6, inv1);

        vm.prank(stranger);
        vm.expectRevert(PaydayGuard.NotAuthorized.selector);
        guard.pay(alice, 1e6, inv1);
    }

    function testOnlyOwnerAdminAndRecover() public {
        vm.prank(stranger);
        vm.expectRevert(PaydayGuard.NotOwner.selector);
        guard.setPayee(bob, true);

        vm.prank(stranger);
        vm.expectRevert(PaydayGuard.NotOwner.selector);
        guard.setCaps(1, 1);

        vm.prank(stranger);
        vm.expectRevert(PaydayGuard.NotOwner.selector);
        guard.setAgent(stranger);

        vm.prank(stranger);
        vm.expectRevert(PaydayGuard.NotOwner.selector);
        guard.recover(stranger, 1e6);

        uint256 before = token.balanceOf(address(guard));
        guard.recover(owner, 100e6);
        assertEq(token.balanceOf(owner), 100e6);
        assertEq(token.balanceOf(address(guard)), before - 100e6);
    }

    function testRemovedPayeeCannotBePaid() public {
        guard.setPayee(alice, false);
        vm.prank(agent);
        vm.expectRevert(PaydayGuard.PayeeNotAllowed.selector);
        guard.pay(alice, 1e6, inv1);
    }
}
