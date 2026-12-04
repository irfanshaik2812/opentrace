// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title OpenTraceTestToken
 * @notice Sepolia testnet ERC-20 token for OPEN TRACE distribution demonstrations. Test tokens carry zero real monetary value.
 */
contract OpenTraceTestToken is ERC20, Ownable {
    constructor(address initialOwner) ERC20("Open Trace Test INR", "OTINR") Ownable(initialOwner) {
        _mint(initialOwner, 10_000_000 * 10 ** decimals());
    }

    function mint(address to, uint256 amount) external onlyOwner {
        _mint(to, amount);
    }
}
