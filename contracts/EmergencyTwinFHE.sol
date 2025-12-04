// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { FHE, euint32, ebool } from "@fhevm/solidity/lib/FHE.sol";
import { SepoliaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract EmergencyTwinFHE is SepoliaConfig {
    struct EncryptedCityData {
        uint256 zoneId;
        euint32 encryptedPopulation;      // Encrypted population density
        euint32 encryptedInfrastructure;  // Encrypted infrastructure status
        euint32 encryptedRiskLevel;       // Encrypted area risk assessment
        uint256 timestamp;
    }
    
    struct EncryptedResource {
        uint256 resourceId;
        euint32 encryptedType;           // Encrypted resource type
        euint32 encryptedQuantity;        // Encrypted resource amount
        euint32 encryptedLocation;       // Encrypted deployment location
        uint256 timestamp;
    }
    
    struct DecryptedSimulation {
        uint32 effectivenessScore;
        uint32 coveragePercentage;
        bool isSimulated;
    }

    uint256 public zoneCount;
    uint256 public resourceCount;
    mapping(uint256 => EncryptedCityData) public cityZones;
    mapping(uint256 => EncryptedResource) public emergencyResources;
    mapping(uint256 => DecryptedSimulation) public simulationResults;
    
    mapping(uint256 => euint32) private encryptedZoneStats;
    uint256[] private zoneList;
    
    mapping(uint256 => uint256) private requestToSimulationId;
    
    event ZoneUpdated(uint256 indexed zoneId, uint256 timestamp);
    event ResourceDeployed(uint256 indexed resourceId);
    event SimulationRequested(uint256 indexed simulationId);
    event SimulationCompleted(uint256 indexed simulationId);
    
    modifier onlyCommander() {
        // Add emergency commander authorization
        _;
    }
    
    modifier onlySensor() {
        // Add IoT sensor authorization
        _;
    }
    
    function updateCityZone(
        euint32 encryptedPopulation,
        euint32 encryptedInfrastructure,
        euint32 encryptedRiskLevel
    ) public onlySensor {
        zoneCount += 1;
        uint256 newId = zoneCount;
        
        cityZones[newId] = EncryptedCityData({
            zoneId: newId,
            encryptedPopulation: encryptedPopulation,
            encryptedInfrastructure: encryptedInfrastructure,
            encryptedRiskLevel: encryptedRiskLevel,
            timestamp: block.timestamp
        });
        
        emit ZoneUpdated(newId, block.timestamp);
    }
    
    function deployEmergencyResource(
        euint32 encryptedType,
        euint32 encryptedQuantity,
        euint32 encryptedLocation
    ) public onlyCommander {
        resourceCount += 1;
        uint256 newId = resourceCount;
        
        emergencyResources[newId] = EncryptedResource({
            resourceId: newId,
            encryptedType: encryptedType,
            encryptedQuantity: encryptedQuantity,
            encryptedLocation: encryptedLocation,
            timestamp: block.timestamp
        });
        
        emit ResourceDeployed(newId);
    }
    
    function requestResponseSimulation(
        uint256[] memory resourceIds,
        uint256[] memory zoneIds
    ) public onlyCommander {
        uint256 simulationId = uint256(keccak256(abi.encodePacked(block.timestamp, msg.sender)));
        
        bytes32[] memory ciphertexts = new bytes32[](resourceIds.length * 3 + zoneIds.length * 3);
        
        uint256 counter = 0;
        for (uint i = 0; i < resourceIds.length; i++) {
            EncryptedResource storage res = emergencyResources[resourceIds[i]];
            ciphertexts[counter++] = FHE.toBytes32(res.encryptedType);
            ciphertexts[counter++] = FHE.toBytes32(res.encryptedQuantity);
            ciphertexts[counter++] = FHE.toBytes32(res.encryptedLocation);
        }
        
        for (uint j = 0; j < zoneIds.length; j++) {
            EncryptedCityData storage zone = cityZones[zoneIds[j]];
            ciphertexts[counter++] = FHE.toBytes32(zone.encryptedPopulation);
            ciphertexts[counter++] = FHE.toBytes32(zone.encryptedInfrastructure);
            ciphertexts[counter++] = FHE.toBytes32(zone.encryptedRiskLevel);
        }
        
        uint256 reqId = FHE.requestDecryption(ciphertexts, this.runSimulation.selector);
        requestToSimulationId[reqId] = simulationId;
        
        emit SimulationRequested(simulationId);
    }
    
    function runSimulation(
        uint256 requestId,
        bytes memory cleartexts,
        bytes memory proof
    ) public {
        uint256 simulationId = requestToSimulationId[requestId];
        require(simulationId != 0, "Invalid request");
        
        FHE.checkSignatures(requestId, cleartexts, proof);
        
        uint32[] memory results = abi.decode(cleartexts, (uint32[]));
        
        // Simplified simulation logic
        uint32 effectiveness = 0;
        uint32 coverage = 0;
        uint32 totalResources = 0;
        uint32 totalPopulation = 0;
        
        uint256 resourceCount = results.length / 6;
        for (uint i = 0; i < resourceCount; i++) {
            uint32 resType = results[i*3];
            uint32 quantity = results[i*3+1];
            uint32 location = results[i*3+2];
            
            uint32 zonePop = results[resourceCount*3 + i*3];
            uint32 zoneInfra = results[resourceCount*3 + i*3+1];
            uint32 zoneRisk = results[resourceCount*3 + i*3+2];
            
            effectiveness += (resType * quantity * zoneInfra) / 100;
            coverage += (quantity * zonePop) / 1000;
            totalResources += quantity;
            totalPopulation += zonePop;
        }
        
        uint32 effectivenessScore = effectiveness / totalResources;
        uint32 coveragePercentage = coverage * 100 / totalPopulation;
        
        simulationResults[simulationId] = DecryptedSimulation({
            effectivenessScore: effectivenessScore,
            coveragePercentage: coveragePercentage,
            isSimulated: true
        });
        
        emit SimulationCompleted(simulationId);
    }
    
    function getSimulationResult(uint256 simulationId) public view returns (
        uint32 effectivenessScore,
        uint32 coveragePercentage,
        bool isSimulated
    ) {
        DecryptedSimulation storage s = simulationResults[simulationId];
        return (s.effectivenessScore, s.coveragePercentage, s.isSimulated);
    }
    
    function calculateOptimalDistribution(euint32[] memory resourceTypes, euint32[] memory zoneNeeds) 
        public pure returns (euint32[] memory) 
    {
        require(resourceTypes.length == zoneNeeds.length, "Array length mismatch");
        
        euint32[] memory distribution = new euint32[](resourceTypes.length);
        for (uint i = 0; i < resourceTypes.length; i++) {
            distribution[i] = FHE.div(FHE.mul(resourceTypes[i], zoneNeeds[i]), FHE.asEuint32(100));
        }
        return distribution;
    }
    
    function requestZoneStats(uint256 zoneId) public onlyCommander {
        euint32 stats = encryptedZoneStats[zoneId];
        require(FHE.isInitialized(stats), "Zone not found");
        
        bytes32[] memory ciphertexts = new bytes32[](1);
        ciphertexts[0] = FHE.toBytes32(stats);
        
        uint256 reqId = FHE.requestDecryption(ciphertexts, this.decryptZoneStats.selector);
        requestToSimulationId[reqId] = zoneId;
    }
    
    function decryptZoneStats(
        uint256 requestId,
        bytes memory cleartexts,
        bytes memory proof
    ) public {
        uint256 zoneId = requestToSimulationId[requestId];
        
        FHE.checkSignatures(requestId, cleartexts, proof);
        
        uint32 stats = abi.decode(cleartexts, (uint32));
        // Handle decrypted zone statistics
    }
    
    function bytes32ToUint(bytes32 b) private pure returns (uint256) {
        return uint256(b);
    }
}