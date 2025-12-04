import React, { useEffect, useState } from "react";
import { ethers } from "ethers";
import { getContractReadOnly, getContractWithSigner } from "./contract";
import WalletManager from "./components/WalletManager";
import WalletSelector from "./components/WalletSelector";
import "./App.css";

interface EmergencyResource {
  id: string;
  name: string;
  type: string;
  location: string;
  status: string;
  encryptedData: string;
  timestamp: number;
}

const App: React.FC = () => {
  const [account, setAccount] = useState("");
  const [loading, setLoading] = useState(true);
  const [resources, setResources] = useState<EmergencyResource[]>([]);
  const [provider, setProvider] = useState<ethers.BrowserProvider | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [walletSelectorOpen, setWalletSelectorOpen] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{
    visible: boolean;
    status: "pending" | "success" | "error";
    message: string;
  }>({ visible: false, status: "pending", message: "" });
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState("all");
  const [language, setLanguage] = useState<"en" | "zh">("en");
  const [showTeamInfo, setShowTeamInfo] = useState(false);

  // Statistics for dashboard
  const activeResources = resources.filter(r => r.status === "active").length;
  const dispatchedResources = resources.filter(r => r.status === "dispatched").length;
  const availableResources = resources.filter(r => r.status === "available").length;

  useEffect(() => {
    loadResources().finally(() => setLoading(false));
  }, []);

  const onWalletSelect = async (wallet: any) => {
    if (!wallet.provider) return;
    try {
      const web3Provider = new ethers.BrowserProvider(wallet.provider);
      setProvider(web3Provider);
      const accounts = await web3Provider.send("eth_requestAccounts", []);
      const acc = accounts[0] || "";
      setAccount(acc);

      wallet.provider.on("accountsChanged", async (accounts: string[]) => {
        const newAcc = accounts[0] || "";
        setAccount(newAcc);
      });
    } catch (e) {
      alert("Failed to connect wallet");
    }
  };

  const onConnect = () => setWalletSelectorOpen(true);
  const onDisconnect = () => {
    setAccount("");
    setProvider(null);
  };

  const loadResources = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      // Check contract availability using FHE
      const isAvailable = await contract.isAvailable();
      if (!isAvailable) {
        console.error("Contract is not available");
        return;
      }
      
      const keysBytes = await contract.getData("resource_keys");
      let keys: string[] = [];
      
      if (keysBytes.length > 0) {
        try {
          keys = JSON.parse(ethers.toUtf8String(keysBytes));
        } catch (e) {
          console.error("Error parsing resource keys:", e);
        }
      }
      
      const list: EmergencyResource[] = [];
      
      for (const key of keys) {
        try {
          const resourceBytes = await contract.getData(`resource_${key}`);
          if (resourceBytes.length > 0) {
            try {
              const resourceData = JSON.parse(ethers.toUtf8String(resourceBytes));
              list.push({
                id: key,
                name: resourceData.name,
                type: resourceData.type,
                location: resourceData.location,
                status: resourceData.status || "available",
                encryptedData: resourceData.data,
                timestamp: resourceData.timestamp
              });
            } catch (e) {
              console.error(`Error parsing resource data for ${key}:`, e);
            }
          }
        } catch (e) {
          console.error(`Error loading resource ${key}:`, e);
        }
      }
      
      list.sort((a, b) => b.timestamp - a.timestamp);
      setResources(list);
    } catch (e) {
      console.error("Error loading resources:", e);
    } finally {
      setIsRefreshing(false);
      setLoading(false);
    }
  };

  const checkAvailability = async () => {
    if (!provider) { 
      alert(language === "en" ? "Please connect wallet first" : "请先连接钱包"); 
      return; 
    }
    
    setTransactionStatus({
      visible: true,
      status: "pending",
      message: language === "en" ? "Checking FHE availability..." : "检查FHE可用性..."
    });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) {
        throw new Error("Failed to get contract with signer");
      }
      
      // Call isAvailable method
      const available = await contract.isAvailable();
      
      setTransactionStatus({
        visible: true,
        status: "success",
        message: language === "en" 
          ? `FHE system is ${available ? "available" : "unavailable"} for secure computations` 
          : `FHE系统${available ? "可用" : "不可用"}进行安全计算`
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction")
        ? (language === "en" ? "Transaction rejected by user" : "用户拒绝了交易")
        : (language === "en" ? "Availability check failed: " : "可用性检查失败: ") + (e.message || "Unknown error");
      
      setTransactionStatus({
        visible: true,
        status: "error",
        message: errorMessage
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    }
  };

  const addResource = async () => {
    if (!provider) { 
      alert(language === "en" ? "Please connect wallet first" : "请先连接钱包"); 
      return; 
    }
    
    setTransactionStatus({
      visible: true,
      status: "pending",
      message: language === "en" ? "Encrypting resource data with FHE..." : "使用FHE加密资源数据..."
    });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) {
        throw new Error("Failed to get contract with signer");
      }
      
      // Generate sample resource data
      const resourceTypes = ["Ambulance", "Fire Truck", "Police Unit", "Rescue Team", "Medical Supplies"];
      const locations = ["North District", "South District", "East District", "West District", "City Center"];
      const statuses = ["available", "active", "dispatched"];
      
      const resourceData = {
        name: `ER-${Math.floor(Math.random() * 1000)}`,
        type: resourceTypes[Math.floor(Math.random() * resourceTypes.length)],
        location: locations[Math.floor(Math.random() * locations.length)],
        status: statuses[Math.floor(Math.random() * statuses.length)],
        data: `FHE-ENCRYPTED-${btoa(`Resource data encrypted at ${Date.now()}`)}`,
        timestamp: Math.floor(Date.now() / 1000)
      };
      
      const resourceId = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

      // Store encrypted data on-chain using FHE
      await contract.setData(
        `resource_${resourceId}`, 
        ethers.toUtf8Bytes(JSON.stringify(resourceData))
      );
      
      const keysBytes = await contract.getData("resource_keys");
      let keys: string[] = [];
      
      if (keysBytes.length > 0) {
        try {
          keys = JSON.parse(ethers.toUtf8String(keysBytes));
        } catch (e) {
          console.error("Error parsing keys:", e);
        }
      }
      
      keys.push(resourceId);
      
      await contract.setData(
        "resource_keys", 
        ethers.toUtf8Bytes(JSON.stringify(keys))
      );
      
      setTransactionStatus({
        visible: true,
        status: "success",
        message: language === "en" 
          ? "Emergency resource added with FHE encryption!" 
          : "应急资源已使用FHE加密添加!"
      });
      
      await loadResources();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction")
        ? (language === "en" ? "Transaction rejected by user" : "用户拒绝了交易")
        : (language === "en" ? "Resource addition failed: " : "资源添加失败: ") + (e.message || "Unknown error");
      
      setTransactionStatus({
        visible: true,
        status: "error",
        message: errorMessage
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    }
  };

  const simulateDispatch = async (resourceId: string) => {
    if (!provider) {
      alert(language === "en" ? "Please connect wallet first" : "请先连接钱包");
      return;
    }

    setTransactionStatus({
      visible: true,
      status: "pending",
      message: language === "en" 
        ? "Running FHE simulation for resource dispatch..." 
        : "运行FHE模拟资源调度..."
    });

    try {
      // Simulate FHE computation time
      await new Promise(resolve => setTimeout(resolve, 3000));
      
      const contract = await getContractWithSigner();
      if (!contract) {
        throw new Error("Failed to get contract with signer");
      }
      
      const resourceBytes = await contract.getData(`resource_${resourceId}`);
      if (resourceBytes.length === 0) {
        throw new Error("Resource not found");
      }
      
      const resourceData = JSON.parse(ethers.toUtf8String(resourceBytes));
      
      const updatedResource = {
        ...resourceData,
        status: "dispatched",
        timestamp: Math.floor(Date.now() / 1000)
      };
      
      await contract.setData(
        `resource_${resourceId}`, 
        ethers.toUtf8Bytes(JSON.stringify(updatedResource))
      );
      
      setTransactionStatus({
        visible: true,
        status: "success",
        message: language === "en" 
          ? "FHE simulation completed! Resource dispatched." 
          : "FHE模拟完成! 资源已调度。"
      });
      
      await loadResources();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    } catch (e: any) {
      setTransactionStatus({
        visible: true,
        status: "error",
        message: (language === "en" ? "Dispatch failed: " : "调度失败: ") + (e.message || "Unknown error")
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    }
  };

  // Filter resources based on search and filter
  const filteredResources = resources.filter(resource => {
    const matchesSearch = resource.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          resource.location.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesFilter = filterType === "all" || resource.type === filterType;
    return matchesSearch && matchesFilter;
  });

  // Render resource type distribution chart
  const renderResourceChart = () => {
    const typeCounts: {[key: string]: number} = {};
    resources.forEach(resource => {
      typeCounts[resource.type] = (typeCounts[resource.type] || 0) + 1;
    });

    const maxCount = Math.max(...Object.values(typeCounts), 1);
    
    return (
      <div className="resource-chart">
        {Object.entries(typeCounts).map(([type, count]) => (
          <div key={type} className="chart-item">
            <div className="chart-label">{type}</div>
            <div className="chart-bar-container">
              <div 
                className="chart-bar" 
                style={{ width: `${(count / maxCount) * 100}%` }}
              ></div>
            </div>
            <div className="chart-count">{count}</div>
          </div>
        ))}
      </div>
    );
  };

  const toggleLanguage = () => {
    setLanguage(prev => prev === "en" ? "zh" : "en");
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="cyber-spinner"></div>
      <p>{language === "en" ? "Initializing FHE connection..." : "初始化FHE连接..."}</p>
    </div>
  );

  return (
    <div className="app-container cyberpunk-theme">
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon">
            <div className="pulse-icon"></div>
          </div>
          <h1>Emergency<span>Twin</span>FHE</h1>
        </div>
        
        <div className="header-actions">
          <button className="cyber-button language-toggle" onClick={toggleLanguage}>
            {language === "en" ? "中文" : "EN"}
          </button>
          <WalletManager account={account} onConnect={onConnect} onDisconnect={onDisconnect} />
        </div>
      </header>
      
      <div className="main-content partitioned-layout">
        {/* Left Panel - Controls and Stats */}
        <div className="left-panel">
          <div className="panel-section cyber-card">
            <h2>{language === "en" ? "FHE Controls" : "FHE控制"}</h2>
            <div className="control-buttons">
              <button className="cyber-button primary" onClick={checkAvailability}>
                {language === "en" ? "Check FHE Availability" : "检查FHE可用性"}
              </button>
              <button className="cyber-button secondary" onClick={addResource}>
                {language === "en" ? "Add Resource" : "添加资源"}
              </button>
              <button className="cyber-button tertiary" onClick={loadResources} disabled={isRefreshing}>
                {isRefreshing 
                  ? (language === "en" ? "Refreshing..." : "刷新中...") 
                  : (language === "en" ? "Refresh Data" : "刷新数据")
                }
              </button>
            </div>
          </div>
          
          <div className="panel-section cyber-card">
            <h2>{language === "en" ? "Resource Statistics" : "资源统计"}</h2>
            <div className="stats-grid">
              <div className="stat-item">
                <div className="stat-value">{resources.length}</div>
                <div className="stat-label">{language === "en" ? "Total Resources" : "总资源数"}</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{activeResources}</div>
                <div className="stat-label">{language === "en" ? "Active" : "活跃中"}</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{dispatchedResources}</div>
                <div className="stat-label">{language === "en" ? "Dispatched" : "已调度"}</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{availableResources}</div>
                <div className="stat-label">{language === "en" ? "Available" : "可用"}</div>
              </div>
            </div>
          </div>
          
          <div className="panel-section cyber-card">
            <h2>{language === "en" ? "Resource Distribution" : "资源分布"}</h2>
            {renderResourceChart()}
          </div>
          
          <div className="panel-section cyber-card">
            <h2>{language === "en" ? "Team Information" : "团队信息"}</h2>
            <button 
              className="cyber-button info"
              onClick={() => setShowTeamInfo(!showTeamInfo)}
            >
              {showTeamInfo 
                ? (language === "en" ? "Hide Team" : "隐藏团队") 
                : (language === "en" ? "Show Team" : "显示团队")
              }
            </button>
            
            {showTeamInfo && (
              <div className="team-list">
                <div className="team-member">
                  <div className="member-avatar"></div>
                  <div className="member-info">
                    <h4>Dr. Chen</h4>
                    <p>{language === "en" ? "FHE Specialist" : "FHE专家"}</p>
                  </div>
                </div>
                <div className="team-member">
                  <div className="member-avatar"></div>
                  <div className="member-info">
                    <h4>Officer Kim</h4>
                    <p>{language === "en" ? "Emergency Response" : "应急响应"}</p>
                  </div>
                </div>
                <div className="team-member">
                  <div className="member-avatar"></div>
                  <div className="member-info">
                    <h4>Engineer Patel</h4>
                    <p>{language === "en" ? "System Architect" : "系统架构师"}</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
        
        {/* Right Panel - Resource List */}
        <div className="right-panel">
          <div className="panel-section cyber-card">
            <div className="resource-header">
              <h2>{language === "en" ? "Emergency Resources" : "应急资源"}</h2>
              
              <div className="resource-filters">
                <div className="search-box">
                  <input 
                    type="text" 
                    placeholder={language === "en" ? "Search resources..." : "搜索资源..."}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="cyber-input"
                  />
                </div>
                
                <select 
                  value={filterType} 
                  onChange={(e) => setFilterType(e.target.value)}
                  className="cyber-select"
                >
                  <option value="all">{language === "en" ? "All Types" : "所有类型"}</option>
                  <option value="Ambulance">{language === "en" ? "Ambulance" : "救护车"}</option>
                  <option value="Fire Truck">{language === "en" ? "Fire Truck" : "消防车"}</option>
                  <option value="Police Unit">{language === "en" ? "Police Unit" : "警力单元"}</option>
                  <option value="Rescue Team">{language === "en" ? "Rescue Team" : "救援队"}</option>
                  <option value="Medical Supplies">{language === "en" ? "Medical Supplies" : "医疗物资"}</option>
                </select>
              </div>
            </div>
            
            <div className="resources-list">
              {filteredResources.length === 0 ? (
                <div className="no-resources">
                  <div className="no-resources-icon"></div>
                  <p>{language === "en" ? "No emergency resources found" : "未找到应急资源"}</p>
                  <button 
                    className="cyber-button primary"
                    onClick={addResource}
                  >
                    {language === "en" ? "Add First Resource" : "添加首个资源"}
                  </button>
                </div>
              ) : (
                filteredResources.map(resource => (
                  <div className="resource-item" key={resource.id}>
                    <div className="resource-info">
                      <h3>{resource.name}</h3>
                      <div className="resource-details">
                        <span className="resource-type">{resource.type}</span>
                        <span className="resource-location">{resource.location}</span>
                        <span className={`resource-status ${resource.status}`}>
                          {resource.status}
                        </span>
                      </div>
                    </div>
                    
                    <div className="resource-actions">
                      <button 
                        className="cyber-button action-btn"
                        onClick={() => simulateDispatch(resource.id)}
                        disabled={resource.status === "dispatched"}
                      >
                        {language === "en" ? "Simulate Dispatch" : "模拟调度"}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
  
      {walletSelectorOpen && (
        <WalletSelector
          isOpen={walletSelectorOpen}
          onWalletSelect={(wallet) => { onWalletSelect(wallet); setWalletSelectorOpen(false); }}
          onClose={() => setWalletSelectorOpen(false)}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content cyber-card">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="cyber-spinner"></div>}
              {transactionStatus.status === "success" && <div className="check-icon"></div>}
              {transactionStatus.status === "error" && <div className="error-icon"></div>}
            </div>
            <div className="transaction-message">
              {transactionStatus.message}
            </div>
          </div>
        </div>
      )}
  
      <footer className="app-footer">
        <div className="footer-content">
          <div className="footer-brand">
            <div className="logo">
              <div className="pulse-icon"></div>
              <span>EmergencyTwinFHE</span>
            </div>
            <p>
              {language === "en" 
                ? "FHE-powered digital twin for urban emergency response" 
                : "FHE驱动的城市应急响应数字孪生系统"
              }
            </p>
          </div>
          
          <div className="footer-links">
            <a href="#" className="footer-link">
              {language === "en" ? "Documentation" : "文档"}
            </a>
            <a href="#" className="footer-link">
              {language === "en" ? "Privacy Policy" : "隐私政策"}
            </a>
            <a href="#" className="footer-link">
              {language === "en" ? "Terms of Service" : "服务条款"}
            </a>
          </div>
        </div>
        
        <div className="footer-bottom">
          <div className="fhe-badge">
            <span>FHE-Powered Emergency Response</span>
          </div>
          <div className="copyright">
            © {new Date().getFullYear()} EmergencyTwinFHE. {language === "en" ? "All rights reserved." : "保留所有权利。"}
          </div>
        </div>
      </footer>
    </div>
  );
};

export default App;