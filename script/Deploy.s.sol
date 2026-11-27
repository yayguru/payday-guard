// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {MockUSD} from "../contracts/MockUSD.sol";
import {PaydayGuard} from "../contracts/PaydayGuard.sol";

/// @dev Deploys MockUSD + PaydayGuard, mints a demo float, and allowlists payees from env.
///      Required env: OWNER_PRIVATE_KEY, AGENT_ADDRESS
///      Optional: DAILY_CAP (default 50e6), MAX_PAYMENT (default 50e6),
///                PAYEE_ALICE, PAYEE_CARLOS
contract Deploy is Script {
    function run() external {
        uint256 ownerKey = vm.envUint("OWNER_PRIVATE_KEY");
        address agent = vm.envAddress("AGENT_ADDRESS");
        uint256 dailyCap = vm.envOr("DAILY_CAP", uint256(50 * 1e6));
        uint256 maxPayment = vm.envOr("MAX_PAYMENT", uint256(50 * 1e6));
        address alice = vm.envOr("PAYEE_ALICE", address(0));
        address carlos = vm.envOr("PAYEE_CARLOS", address(0));

        vm.startBroadcast(ownerKey);

        MockUSD token = new MockUSD();
        PaydayGuard guard = new PaydayGuard(address(token), agent, dailyCap, maxPayment);
        token.mint(address(guard), 10_000 * 1e6);

        if (alice != address(0)) guard.setPayee(alice, true);
        if (carlos != address(0)) guard.setPayee(carlos, true);

        vm.stopBroadcast();

        console2.log("MOCK_USD_ADDRESS", address(token));
        console2.log("PAYDAY_GUARD_ADDRESS", address(guard));
        console2.log("AGENT_ADDRESS", agent);
        console2.log("DAILY_CAP", dailyCap);
        console2.log("MAX_PAYMENT", maxPayment);
    }
}
